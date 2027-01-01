
window.ZZZLogic = (function () {
  "use strict";

  var NA = "not_applicable";

  function isNA(v) { return v === NA; }
  function isValid(v) { return v !== null && v !== undefined && v !== "" && v !== NA; }
  function isNum(v) { return typeof v === "number" && isFinite(v); }


  function canonicalUnit(unit) {
    if (unit === "%") return "ratio";
    return unit;
  }
  function isPercentUnit(unit) {
    return unit === "ratio" || unit === "%";
  }

  function toCanonicalValue(value, unit) {
    return { value: value, unit: canonicalUnit(unit) };
  }


  function percentToRatio(input) {
    if (input === null || input === undefined || input === "") return null;
    var n = Number(input);
    if (isNaN(n)) return null;
    return n / 100;
  }
  function ratioToPercent(ratio) {
    if (!isNum(ratio)) return null;

    return Math.round(ratio * 100 * 1e9) / 1e9;
  }


  function formatValue(value, unit) {
    if (!isNum(value)) return null;
    var cu = canonicalUnit(unit); // P0-11: 表示も正規形経由に統一（"%" ラベルでも小数として表示）
    if (cu === "ratio") {
      var pct = value * 100;
      var s = (Math.round(pct * 1000) / 1000).toString();
      return s + "%";
    }
    var num = (Math.round(value * 10000) / 10000).toString();
    if (!cu || cu === NA) return num;
    if (cu === "ratio_of_atk") return num + "（攻撃力比）";
    return num + cu;
  }


  var CLASS_LABELS = {
    self: "自己バフ",
    ally: "味方バフ",
    enemy: "敵デバフ",
    engine: "音動機効果",
    disc: "ディスク効果",
    mindscape: "心象映画による追加・変更効果",
    special: "特殊強化効果（ステータス参照型）",
    entity: "召喚物・特殊エンティティへの効果",
    unclassified: "未分類"
  };
  var CLASS_ORDER = ["self", "ally", "enemy", "engine", "disc", "mindscape", "special", "entity", "unclassified"];

  function classifyEffect(e) {
    if (e.category === "w_engine" || e.source_type === "音動機") return "engine";
    if (e.category === "disc" || e.source_type === "ディスクセット効果") return "disc";
    if (isValid(e.modification_type)) return "mindscape";
    if (isValid(e.reference_stat)) return "special";

    var tt = isValid(e.target_type) ? e.target_type : null;
    if (tt === "enemy") return "enemy";
    if (tt === "entity") return "entity"; // 召喚物・特殊エンティティ（full-v8、通常一覧と分離）
    if (tt === "all_members" || tt === "other_members" || tt === "selected_member" || tt === "self_and_selected_member" ||
        tt === "active_member" || tt === "filtered_members" ||
        tt === "all_members_and_entity") return "ally";
    if (tt === "self" || tt === "self_and_entity") return "self";

    return "unclassified";
  }


  function activationClass(e) {
    var c = e && isValid(e.activation_class) ? String(e.activation_class) : null;
    if (c === "always" || c === "normal_assumed" || c === "additional" ||
        c === "break_limited" || c === "special" || c === "exclusive" || c === "unknown") {
      return c;
    }
    return "unknown"; // 構造化列が無いレコードは不明に倒す（推測で分類しない）
  }
  function activationKind(e) {
    var c = activationClass(e);
    if (c === "always" || c === "normal_assumed") return "always";
    if (c === "unknown") return "unknown";
    return "conditional";
  }
  function isConditional(e) { return activationKind(e) === "conditional"; }


  function combatActivationClass(e) {
    if (activationClass(e) !== "additional") return activationClass(e);
    var c = e && isValid(e.combat_activation_class) ? String(e.combat_activation_class) : null;
    if (c === "always" || c === "normal_assumed" || c === "break_limited" ||
        c === "special" || c === "exclusive" || c === "unknown") return c;
    return "unknown";
  }


  function stackCategoriesOf(e) {
    var raw = e ? e.stack_categories : null;
    if (!raw) return [];
    if (Object.prototype.toString.call(raw) === "[object Array]") return raw.slice();
    try {
      var p = JSON.parse(String(raw));
      return Object.prototype.toString.call(p) === "[object Array]" ? p : [];
    } catch (err) { return []; }
  }


  function pickLeveledValue(values, levelType, wantedLevel) {


    var rows = values.filter(function (v) {
      return v.level_type === levelType &&
        (v.parameter_type === null || v.parameter_type === undefined || v.parameter_type === "effect_value");
    });
    if (!rows.length) return { found: false, exact: false, rows: [] };
    var exact = rows.filter(function (v) { return String(v.level) === String(wantedLevel); });
    if (exact.length) return { found: true, exact: true, row: exact[0], rows: rows };
    return { found: false, exact: false, rows: rows };
  }


  function pickParameterValue(values, levelType, wantedLevel, parameterType) {
    var rows = values.filter(function (v) {
      return v.level_type === levelType && v.parameter_type === parameterType &&
        String(v.level) === String(wantedLevel);
    });
    return rows.length ? rows[0] : null;
  }

  function referenceLevelsNote(rows, label) {
    if (!rows.length) return null;
    var parts = rows.map(function (r) {
      var v = formatValue(r.value, r.unit);
      return label + r.level + " = " + (v === null ? "（数値なし）" : v);
    });
    return "取得済みの別レベルの値（参考情報）: " + parts.join(" / ");
  }



  function memberSkillLevel(member) {
    const has = key => Object.hasOwn(member, key);
    const rank = has("mindscape") ? member.mindscape : 0;
    if (!Number.isInteger(rank) || rank < 0 || rank > 6) return null;
    const mode = has("skillLevelMode") ? member.skillLevelMode : (has("skillLevel") ? "manual" : "auto");
    if (mode === "auto" && !has("skillLevel")) return rank >= 5 ? 16 : rank >= 3 ? 14 : 12;
    const level = member.skillLevel;
    return mode === "manual" && has("skillLevel") && Number.isInteger(level) &&
      level >= 1 && level <= 16 ? level : null;
  }

  function wantedLevelFor(levelType, ctx) {
    if (levelType === "skill_level") return Number.isInteger(ctx.skillLevel) && ctx.skillLevel >= 1 && ctx.skillLevel <= 16 ? ctx.skillLevel : null;
    if (levelType === "core_skill") return ctx.coreSkill != null ? ctx.coreSkill : null;
    if (levelType === "w_engine_refinement") return "W" + (ctx.refinement || 1);


    if (levelType === "potential_stage") return ctx.potentialStage != null ? ctx.potentialStage : null;


    if (levelType === "agent_level") return ctx.agentLevel != null ? ctx.agentLevel : null;



    if (levelType === "party_count") return ctx.partyCount != null ? ctx.partyCount : null;
    return null;
  }


  function partyCountFor(db, party, e, ownerIndex) {
    if (!e || !isValid(e.party_count_dimension) || !isValid(e.party_count_value)) return null;
    var key = e.party_count_dimension === "attribute" ? "attribute"
      : e.party_count_dimension === "role" ? "role"
      : e.party_count_dimension === "faction" ? "faction" : null;
    if (!key) return null;
    var masters = (db && db.agent_master) || {};
    var includesSelf = !(e.party_count_includes_self === false ||
                         e.party_count_includes_self === "false");
    var count = 0;
    var list = party || [];
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (!m || !m.agent) continue;
      if (!includesSelf && i === ownerIndex) continue;
      var master = masters[m.agent];
      if (!master || !isValid(master[key])) return null;
      if (master[key] === e.party_count_value) count++;
    }
    return count;
  }


  function tryLeveledReference(e, ctx, values, vt) {
    var hasParamRows = values.some(function (v) {
      return v.parameter_type === "conversion_coefficient" || v.parameter_type === "max_value";
    });
    var hasLevelRows = values.some(function (v) {
      return v.parameter_type !== "opening_base" &&
        (v.level_type === "skill_level" || v.level_type === "core_skill" || v.level_type === "w_engine_refinement");
    });
    if (vt !== "leveled_reference" && !hasParamRows && !hasLevelRows) return null;
    var lt = isValid(e.level_type) ? e.level_type
      : (values.length ? values[0].level_type : null);
    if (!lt) return null;
    var want = wantedLevelFor(lt, ctx);
    if (want === null) {

      return { status: "leveled_reference", typeLabel: "レベル依存参照型",
               coefficient: null, coefficientUnit: null,
               maxValue: null, maxValueUnit: null,
               levelType: lt, level: null, rows: values };
    }
    var coefRow = pickParameterValue(values, lt, want, "conversion_coefficient") ||
                  pickLeveledValue(values, lt, want).row || null;
    var capRow = pickParameterValue(values, lt, want, "max_value");



    return { status: "leveled_reference", typeLabel: "レベル依存参照型",
             coefficient: coefRow && isNum(coefRow.value) ? coefRow.value : null,
             coefficientUnit: coefRow && isValid(coefRow.unit) ? canonicalUnit(coefRow.unit) : null,
             maxValue: capRow && isNum(capRow.value) ? capRow.value : null,
             maxValueUnit: capRow && isValid(capRow.unit) ? canonicalUnit(capRow.unit) : null,
             levelType: lt, level: want, rows: values };
  }

  function resolveExactValue(e, ctx) {
    var resolved = resolveBaseValue(e, ctx);
    var modifier = ctx && ctx.mindscapeValue;
    if (isNum(resolved.value) && modifier) {
      if (modifier.operation === "add") resolved.value += modifier.parameter;
      if (modifier.operation === "multiply") resolved.value *= modifier.parameter;
    }
    if (e.stack_value_mode === "per_stack" && (resolved.status === "leveled" || resolved.status === "fixed")) {
      if (!Number.isInteger(e.max_stacks) || e.max_stacks < 1) return { status: "unknown" };
      var stacks = ctx && Number.isInteger(ctx.stacks) ? ctx.stacks : 1;
      resolved.value *= Math.max(0, Math.min(e.max_stacks, stacks));
    }
    if (modifier && isNum(resolved.coefficient)) {
      if (modifier.operation === "reference_multiply") resolved.coefficient *= modifier.parameter;
      if (modifier.operation === "reference_add") resolved.coefficient += modifier.parameter;
    }
    return resolved;
  }

  function resolveBaseValue(e, ctx) {
    ctx = ctx || {};
    var values = ctx.values || [];
    if (e.level_type === "core_skill_party_count") {
      var count = ctx.partyCount;
      var level = ctx.coreSkill;
      var dimensionsKnown = Number.isInteger(count) && count >= 0 &&
        Number.isInteger(level) && level >= 1;
      var matchingCount = dimensionsKnown ? values.filter(function (row) {
        return row.party_count === count;
      }) : [];
      var pick = pickLeveledValue(matchingCount, e.level_type, level);
      if (pick.found && isNum(pick.row.value) && isValid(pick.row.unit)) {
        var resolved = toCanonicalValue(pick.row.value, pick.row.unit);
        return { status: "leveled", value: resolved.value, unit: resolved.unit,
                 levelType: e.level_type, level: level, partyCount: count };
      }
      return { status: "missing_level", levelType: e.level_type,
               level: dimensionsKnown ? level : null, partyCount: count, rows: [] };
    }

    if (e.effect_id === "HG-03") {
      return { status: "unknown", reason: "撃破人数とコアスキル段階に応じた効果量は未確定" };
    }
    var vt = isValid(e.value_type) ? e.value_type : null;


    if (isValid(e.reference_stat) || vt === "reference" || vt === "leveled_reference") {
      var lr = tryLeveledReference(e, ctx, values, vt);
      if (lr) return lr;
      return { status: "reference",
               coefficient: isNum(e.value) ? e.value : null,
               coefficientUnit: isValid(e.unit) ? canonicalUnit(e.unit) : null };
    }

    if (e.category === "w_engine" && isValid(e.refinement) && e.refinement.indexOf("W1") === 0
        && e.refinement.indexOf("〜") >= 0) {
      var w = ctx.refinement || 1;
      var pickW = pickLeveledValue(values, "w_engine_refinement", "W" + w);
      if (pickW.found) {
        var cvW = toCanonicalValue(pickW.row.value, pickW.row.unit); // P0-11
        return { status: "leveled", value: cvW.value, unit: cvW.unit,
                 levelType: "w_engine_refinement", level: "W" + w, rows: pickW.rows };
      }
      return { status: "missing_level", levelType: "w_engine_refinement", level: "W" + w, rows: pickW.rows };
    }



    var effectRows = values.filter(function (v) {
      return v.parameter_type === null || v.parameter_type === undefined ||
             v.parameter_type === "effect_value";
    });
    var ltSet = [];
    if (vt === "leveled" && isValid(e.level_type)) ltSet.push(e.level_type);
    if (vt !== "fixed") {
      ["skill_level", "core_skill", "w_engine_refinement"].forEach(function (lt) {
        if (ltSet.indexOf(lt) < 0 &&
            effectRows.some(function (v) { return v.level_type === lt; })) ltSet.push(lt);
      });
    }
    if (vt === "leveled" || ltSet.length) {
      var firstMissing = null;
      for (var i = 0; i < ltSet.length; i++) {
        var lt2 = ltSet[i];
        var want2 = wantedLevelFor(lt2, ctx);
        if (want2 === null) continue;
        var p = pickLeveledValue(effectRows, lt2, want2);
        if (p.found) {
          var cvL = toCanonicalValue(p.row.value, p.row.unit); // P0-11
          return { status: "leveled", value: cvL.value, unit: cvL.unit,
                   levelType: lt2, level: want2, rows: p.rows };
        }

        if (isValid(e.known_level) && String(e.known_level) === String(want2) && isNum(e.value)) {
          var cvK = toCanonicalValue(e.value, e.unit);
          return { status: "leveled", value: cvK.value, unit: cvK.unit,
                   levelType: lt2, level: want2, basis: "known_level", rows: p.rows };
        }
        if (!firstMissing) {
          firstMissing = { status: "missing_level", levelType: lt2, level: want2, rows: p.rows };
        }
      }
      if (firstMissing) return firstMissing;

      return { status: "missing_level", levelType: ltSet.length ? ltSet[0] : null,
               level: null, rows: effectRows };
    }

    if (isNum(e.value)) {
      var cvF = toCanonicalValue(e.value, e.unit); // P0-11: 集計・表示へ渡す前に正規形へ
      return { status: "fixed", value: cvF.value, unit: cvF.unit };
    }

    return { status: "unknown" };
  }


  function resolveDisplayValue(e, ctx) {
    ctx = ctx || {};
    var r = resolveExactValue(e, {
      refinement: ctx.refinement, skillLevel: ctx.skillLevel, coreSkill: ctx.coreSkill,
      potentialStage: ctx.potentialStage, agentLevel: ctx.agentLevel,
      partyCount: ctx.partyCount, mindscapeValue: ctx.mindscapeValue, stacks: ctx.stacks,
      values: ctx.values || []
    });
    if (r.status === "fixed") {
      return { kind: "value", text: formatValue(r.value, r.unit), note: null };
    }
    if (r.status === "leveled") {
      if (r.levelType === "core_skill_party_count") {
        return { kind: "leveled", text: formatValue(r.value, r.unit),
                 note: "コアスキル段階 " + r.level + "・編成人数 " + r.partyCount + "名" };
      }
      var label = r.levelType === "w_engine_refinement" ? "改造段階 "
        : r.levelType === "core_skill" ? "コアスキル段階 "
        : r.levelType === "party_count" ? "編成人数 " : "スキルLv.";
      return { kind: "leveled", text: formatValue(r.value, r.unit),
               note: label + r.level + (r.levelType === "party_count" ? "名" : "") + " の値" };
    }
    if (r.status === "missing_level") {
      if (r.levelType === "core_skill_party_count") {
        return { kind: "unknown", text: "コア段階と編成人数に対応する値は未取得", note: null };
      }
      var l2 = r.levelType === "w_engine_refinement" ? "改造段階 "
        : r.levelType === "core_skill" ? "コアスキル段階 "
        : r.levelType === "party_count" ? "編成人数 " : "スキルLv.";
      var note = referenceLevelsNote(r.rows || [],
        r.levelType === "w_engine_refinement" ? "W" : (r.levelType === "core_skill" ? "段階 " : (r.levelType === "party_count" ? "人数 " : "Lv.")));
      if (r.level === null || r.level === undefined) {
        return { kind: "unknown", text: "指定レベルの値は未取得", note: note };
      }
      return { kind: "unknown", text: l2 + r.level + (r.levelType === "party_count" ? "名" : "") + " の値は未取得", note: note };
    }
    if (r.status === "leveled_reference") {
      var l3 = r.levelType === "w_engine_refinement" ? "改造段階 "
        : r.levelType === "core_skill" ? "コアスキル段階 " : "スキルLv.";
      var parts = [];
      if (r.coefficient !== null && r.coefficient !== undefined) {
        parts.push("係数 " + formatValue(r.coefficient, r.coefficientUnit));
      }
      if (r.maxValue !== null && r.maxValue !== undefined) {

        parts.push("上限 " + formatValue(r.maxValue, r.maxValueUnit));
      }
      return { kind: "reference", text: "レベル依存参照型（" + e.reference_stat + "）",
               note: (r.level !== null && r.level !== undefined ? l3 + r.level + " の係数・上限値" : "係数・上限値はレベル依存") +
                 (parts.length ? ": " + parts.join(" / ") : "") +
                 "。変換規則は原文を保持。自動解釈は無効化中のため参考計算は行わない" };
    }
    if (r.status === "reference") {
      return { kind: "reference", text: "ステータス参照型（" + e.reference_stat + "）",
               note: "変換規則は原文を保持。自動解釈は無効化中のため参考計算は行わない" };
    }
    return { kind: "unknown", text: "数値未取得", note: r.reason || null };
  }


  var CONVERSION_AUTO_ENABLED = false;
  function parseConversionRule(rule, refValue, maxValue, unit) {
    void rule; void refValue; void maxValue; void unit;
    return null;
  }


  function makeInstanceId(memberIndex, effectId) {
    return memberIndex + ":" + effectId;
  }
  function parseInstanceId(instanceId) {
    var s = String(instanceId);
    var i = s.indexOf(":");
    if (i < 0) return { memberIndex: null, effectId: s };
    return { memberIndex: Number(s.slice(0, i)), effectId: s.slice(i + 1) };
  }


  function normalizeDiscs(discs) {
    var order = [], bySet = {};
    (discs || []).forEach(function (d) {
      if (!d || !d.set) return;
      if (!bySet[d.set]) { bySet[d.set] = { set: d.set, count: 0 }; order.push(bySet[d.set]); }
      bySet[d.set].count += Number(d.count) || 0;
    });
    return order;
  }


  var displayExcludedEffects = new Set(["V-6", "V-6-WIND-BASE", "V-11", "VM-9"]);

  function isDisplayExcludedEffect(id) {
    return displayExcludedEffects.has(id);
  }

  function extractPartyEffects(db, party) {
    var out = [];
    var effects = (db.effects || []).filter(function (effect) { return !isDisplayExcludedEffect(effect.effect_id); });
    party.forEach(function (member, mi) {
      if (!member || !member.agent) return;
      effects.forEach(function (e) {
        if (e.category !== "agent" || e.owner !== member.agent) return;
        var req = isNum(e.required_mindscape) ? e.required_mindscape : 0;
        if (req > (member.mindscape || 0)) return;



        if ((member.mindscape || 0) === 0 && isValid(e.modification_type) &&
            e.source_type !== "ポテンシャル覚醒") return;
        out.push({ effect: e, memberIndex: mi, via: "agent", instanceId: makeInstanceId(mi, e.effect_id) });
      });
      var ownerProfile = db.agent_master && db.agent_master[member.agent];
      function meetsEquipmentRequirements(effect) {
        return (!isValid(effect.equipment_role) || ownerProfile?.role === effect.equipment_role) &&
          (!isValid(effect.equipment_attribute) || ownerProfile?.attribute === effect.equipment_attribute) &&
          (!isValid(effect.equipment_agent) || member.agent === effect.equipment_agent);
      }
      if (member.engine) {
        effects.forEach(function (e) {
          if (e.category === "w_engine" && e.owner === member.engine) {
            if (!meetsEquipmentRequirements(e)) return;
            out.push({ effect: e, memberIndex: mi, via: "engine", instanceId: makeInstanceId(mi, e.effect_id) });
          }
        });
      }
      normalizeDiscs(member.discs).forEach(function (d) {
        effects.forEach(function (e) {
          if (e.category !== "disc" || e.owner !== d.set || !meetsEquipmentRequirements(e)) return;
          if (e.source_name === "2セット効果" && d.count >= 2) {
            out.push({ effect: e, memberIndex: mi, via: "disc", instanceId: makeInstanceId(mi, e.effect_id) });
          } else if (e.source_name === "4セット効果" && d.count >= 4) {
            out.push({ effect: e, memberIndex: mi, via: "disc", instanceId: makeInstanceId(mi, e.effect_id) });
          }
        });
      });
    });
    return out;
  }


  function extractConditionDefs(db, party) {
    var names = {};
    party.forEach(function (m) { if (m && m.agent) names[m.agent] = true; });
    return (db.effects || []).filter(function (e) {
      return e.category === "conditions" && names[e.owner];
    });
  }


  function defaultInstanceState(e, opts) {
    opts = opts || {};
    var cls = activationClass(e);
    var activation = "unset", origin = "default";
    if (cls === "always") { activation = "on"; origin = "always"; }
    else if (cls === "normal_assumed") { activation = "on"; origin = "assumed"; }
    else if (cls === "additional") { activation = "unset"; origin = "ability_unknown"; }
    else if (cls === "break_limited") {
      activation = opts.breakDefault === "off" ? "off" : "on"; origin = activation === "on" ? "assumed" : "break_setting";
    }
    else if (cls === "special") { activation = "on"; origin = "assumed"; }
    else if (cls === "exclusive") { activation = "unset"; origin = "exclusive"; }
    else { activation = "unset"; origin = "default"; }
    return {
      activation: activation,
      activationOrigin: origin,
      stacks: isNum(e.max_stacks) && e.max_stacks > 0 ? e.max_stacks : null,
      refStat: null,


      refMode: "max",
      refValue: null,
      refUnit: null
    };
  }


  function supportsMindscapeOperation(modifier, target) {
    if (modifier.owner !== target.owner) return false;
    if (modifier.source_type !== "心象映画" &&
        !(modifier.source_type === "ポテンシャル覚醒" && modifier.mindscape_operation === "replace")) return false;
    var operation = modifier.mindscape_operation;
    var parameter = modifier.mindscape_parameter;
    if (operation === "scope") return isValid(modifier.damage_scope);
    if (!isNum(parameter)) return false;
    if (operation === "max_stacks") {
      return target.stack_value_mode === "per_stack" &&
        Number.isInteger(parameter) && parameter > 0;
    }
    if (operation === "reference_multiply" || operation === "reference_add") {
      return (target.value_type === "reference" || target.value_type === "leveled_reference") &&
        (operation === "reference_multiply" ? parameter > 0 : canonicalUnit(modifier.unit) === canonicalUnit(target.unit));
    }
    if (operation === "replace") {
      return target.value_type === "fixed" && canonicalUnit(modifier.unit) === canonicalUnit(target.unit);
    }
    return (target.value_type === "fixed" || target.value_type === "leveled") &&
      ((operation === "add" && canonicalUnit(modifier.unit) === canonicalUnit(target.unit)) ||
       (operation === "multiply" && parameter > 0));
  }

  function resolveModifications(items, opts) {
    var present = {};
    items.forEach(function (it) { present[it.instanceId] = it.effect; });
    var structured = Object.create(null);



    var inactiveModifiers = (opts && opts.inactiveModifiers) || {};

    items.forEach(function (it) {
      var e = it.effect;
      var targetId = makeInstanceId(it.memberIndex, e.modified_effect_id);
      var target = present[targetId];
      if (inactiveModifiers[it.instanceId] || !target || e.activation_class !== "always" ||
          e.quality_level === "Q0" || !isValid(e.modification_type)) return;
      var cap = !isValid(e.mindscape_operation) && target.value_type === "leveled_reference" && e.modification_type === "強化" &&
        ((isNum(e.reference_cap_multiplier) && e.reference_cap_multiplier > 0) ||
         (isNum(e.reference_cap_bonus) && e.reference_cap_bonus > 0));
      if (cap || supportsMindscapeOperation(e, target)) {
        if (!structured[targetId]) structured[targetId] = [];
        structured[targetId].push({ instance: it, cap: cap });
      }
    });

    var first = items.map(function (it) {
      var e = it.effect;
      if (!isValid(e.modification_type)) {
        return { status: "resolved", kind: "none", modifiesInstanceId: null, reason: null, warning: null };
      }
      var targetId = isValid(e.modified_effect_id)
        ? makeInstanceId(it.memberIndex, e.modified_effect_id) : null;
      if (inactiveModifiers[it.instanceId]) {
        return { status: "resolved", kind: "potential_inactive", modifiesInstanceId: targetId,
                 reason: "ポテンシャル覚醒が未解放のため、この変更は発動しない", warning: null };
      }
      if (e.modification_type === "追加" && !targetId) {
        return { status: "resolved", kind: "addition", modifiesInstanceId: null, reason: null, warning: null };
      }
      if (targetId && !present[targetId]) {
        var registered = opts?.effectRecords?.get(e.modified_effect_id);
        var reason = "変更対象の効果がこの提供元の抽出結果にない（ID: " + e.modified_effect_id + "）";
        if (opts?.effectRecords && !registered) {
          reason = "変更対象の効果レコードがDBにない（ID: " + e.modified_effect_id + "）";
        } else if (registered && (registered.category === "conditions" || registered.category === "excluded")) {
          reason = "変更対象は通常集計の対象外レコード（ID: " + e.modified_effect_id + "）";
        } else if (registered?.category === "agent" && opts?.party &&
                   !opts.party.some(function (member) { return member?.agent === registered.owner; })) {
          reason = "変更対象のエージェントが編成にいない（効果ID: " + e.modified_effect_id + "）";
        }
        return { status: "unresolved", kind: "modification", modifiesInstanceId: targetId,
                 reason: reason,
                 warning: "心象映画による変更（" + e.modification_type + "）を確定できないため集計対象外: " + reason };
      }
      var operations = structured[targetId] || [];
      if (operations.length === 1 && operations[0].instance === it) {
        return { status: "resolved", kind: operations[0].cap ? "reference_cap_modifier" : "mindscape_modifier",
                 modifiesInstanceId: targetId, reason: "対象効果に心象映画の変更を反映", warning: null };
      }
      return { status: "unresolved", kind: "modification", modifiesInstanceId: targetId,
               reason: "変更（" + e.modification_type + "）の適用方法が構造化されておらず解決方法未確定",
               warning: "心象映画による変更（" + e.modification_type + "）は解決方法が未確定のため集計対象外" };
    });

    var taintedBy = {}; // targetInstanceId -> [modifierInstanceId]
    items.forEach(function (it, i) {
      var r = first[i];
      if (r.status === "unresolved" && r.modifiesInstanceId && present[r.modifiesInstanceId]) {
        if (!taintedBy[r.modifiesInstanceId]) taintedBy[r.modifiesInstanceId] = [];
        taintedBy[r.modifiesInstanceId].push(it.instanceId);
      }
    });
    return items.map(function (it, i) {
      var r = first[i];
      var by = taintedBy[it.instanceId] || [];
      var modifier = (structured[it.instanceId] || [])[0];
      var out = {
        status: r.status, kind: r.kind, modifiesInstanceId: r.modifiesInstanceId,
        modifiedByInstanceIds: by.slice(),
        reason: r.reason, warning: r.warning
      };
      if (out.status === "resolved" && by.length) {
        out.status = "unresolved";
        out.kind = "modification_target";
        out.reason = "心象映画による変更が未解決のため、変更対象の元効果も未解決グループとして扱う";
        out.warning = "この効果は心象映画による変更（未解決）の対象のため、変更前の数値だけを確定値として扱わず集計対象外";
      }
      if (out.status === "resolved" && modifier) {
        var change = modifier.instance.effect;
        out.sourceModifier = { source_type: change.source_type, source_name: change.source_name,
          required_mindscape: change.required_mindscape,
          effect_name: change.effect_name };
        if (modifier.cap) {
          out.referenceCapMultiplier = change.reference_cap_multiplier;
          out.referenceCapBonus = change.reference_cap_bonus;
        } else {
          out.mindscapeValue = { operation: change.mindscape_operation,
                                parameter: change.mindscape_parameter, scope: change.damage_scope,
                                source_type: change.source_type, source_name: change.source_name };
          if (change.mindscape_operation === "reference_multiply" || change.mindscape_operation === "reference_add") {
            out.referenceCapMultiplier = change.reference_cap_multiplier;
            out.referenceCapBonus = change.reference_cap_bonus;
          }
        }
        out.modifiedByInstanceIds.push(modifier.instance.instanceId);
      }
      return out;
    });
  }


  function abilityKey(owner, sourceName) {
    return (owner || "") + "|" + (sourceName || "");
  }
  function findAbility(db, owner, sourceName) {
    var list = (db && db.additional_abilities) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].owner === owner && list[i].source_name === sourceName) return list[i];
    }
    return null;
  }

  function evaluateAbility(ability, party, master) {
    if (!ability) {
      return { verdict: "unknown", reasons: ["追加能力の構造化データが無い（判定不能）"], elementResults: [] };
    }
    if (ability.condition_status !== "structured" || !ability.elements || !ability.elements.length) {
      return { verdict: "unknown",
               reasons: ["編成条件が構造化されていない（条件文が未収録のため判定不能）"],
               elementResults: [] };
    }
    party = party || [];
    master = master || {};
    var ownerIdx = -1;
    party.forEach(function (m, i) { if (m && m.agent === ability.owner) ownerIdx = i; });
    if (ownerIdx < 0) {
      return { verdict: "unknown", reasons: ["編成に " + ability.owner + " がいない"], elementResults: [] };
    }
    var ownerProf = master[ability.owner] || null;
    function profOf(m) { return (m && m.agent) ? (master[m.agent] || null) : null; }
    function fieldKnown(m, field) {
      var p = profOf(m);
      return !!(p && isValid(p[field]));
    }
    function evalElement(el) {
      var others = party.filter(function (m, i) { return i !== ownerIdx && m && m.agent; });
      if (el.type === "same_attribute" || el.type === "same_faction") {
        var field = el.type === "same_attribute" ? "attribute" : "faction";
        var label = field === "attribute" ? "属性" : "所属";
        if (!ownerProf || !isValid(ownerProf[field])) {
          return { result: "unknown", reason: "本人の" + label + "がマスターデータに無い" };
        }
        var mine = ownerProf[field];
        if (others.some(function (m) { var p = profOf(m); return p && p[field] === mine; })) {
          return { result: "satisfied", reason: "同じ" + label + "（" + mine + "）のメンバーがいる" };
        }
        if (others.every(function (m) { return fieldKnown(m, field); })) {
          return { result: "unsatisfied", reason: "同じ" + label + "のメンバーがいない" };
        }
        return { result: "unknown", reason: "一部のメンバーの" + label + "がマスターデータに無い" };
      }
      if (el.type === "specified_role" || el.type === "specified_attribute") {
        var f2 = el.type === "specified_role" ? "role" : "attribute";
        var want = el.type === "specified_role" ? el.role : el.attribute;
        var label2 = (f2 === "role" ? "特性" : "属性") + "「" + want + "」";
        if (others.some(function (m) { var p = profOf(m); return p && p[f2] === want; })) {
          return { result: "satisfied", reason: label2 + "のメンバー（自身以外）がいる" };
        }
        var selfMatch = !!(ownerProf && ownerProf[f2] === want);
        var allKnown = others.every(function (m) { return fieldKnown(m, f2); }) &&
                       !!ownerProf && isValid(ownerProf[f2]);
        if (el.includes_self === false) {
          return allKnown
            ? { result: "unsatisfied", reason: label2 + "のメンバー（自身以外）がいない" }
            : { result: "unknown", reason: "一部のメンバーの" + (f2 === "role" ? "特性" : "属性") + "がマスターデータに無い" };
        }
        if (el.includes_self === true) {
          if (selfMatch) return { result: "satisfied", reason: label2 + "は自身が該当する" };
          return allKnown
            ? { result: "unsatisfied", reason: label2 + "のメンバーがいない" }
            : { result: "unknown", reason: "判定に必要なマスターデータが不足している" };
        }

        if (selfMatch) {
          return { result: "unknown",
                   reason: label2 + "に該当するのは自身だけで、条件が自身を含むか原文で確定できない" };
        }
        return allKnown
          ? { result: "unsatisfied", reason: label2 + "のメンバーがいない" }
          : { result: "unknown", reason: "一部のメンバーのマスターデータが不足している" };
      }
      if (el.type === "other_capability") {



        if (el.capability === "パリィ支援可能") {
          var othersP = party.filter(function (m, i) { return i !== ownerIdx && m && m.agent; });
          if (othersP.some(function (m) { var p = profOf(m); return p && p.can_parry_assist === "true"; })) {
            return { result: "satisfied", reason: "パリィ支援が可能なメンバーがいる（マスターデータで確認）" };
          }
          var allKnownP = othersP.length > 0 && othersP.every(function (m) {
            var p = profOf(m); return p && isValid(p.can_parry_assist);
          });
          if (allKnownP) {
            var selfParry = !!(ownerProf && ownerProf.can_parry_assist === "true");
            if (el.includes_self === true && selfParry) {
              return { result: "satisfied", reason: "パリィ支援が可能なのは自身（条件は自身を含む）" };
            }
            if (el.includes_self === false || !selfParry) {
              return { result: "unsatisfied", reason: "パリィ支援が可能なメンバーがいない" };
            }
            return { result: "unknown",
                     reason: "パリィ支援が可能なのは自身だけで、条件が自身を含むか原文で確定できない" };
          }
          return { result: "unknown",
                   reason: "一部のメンバーのパリィ支援可否がマスターデータに未登録のため判定できない" };
        }
        return { result: "unknown",
                 reason: "固有条件「" + (el.capability || "") + "」の判定材料がマスターデータに無い" };
      }
      return { result: "unknown", reason: "未知の条件要素のため判定できない" };
    }
    function evalSet(elements) {
      return (elements || []).map(function (el) {
        var r = evalElement(el);
        return { element: el, result: r.result, reason: r.reason };
      });
    }
    function combineVerdicts(results, logic) {

      if (!results.length) return "unknown";
      if (logic === "and") {
        if (results.some(function (r) { return r.result === "unsatisfied"; })) return "inactive";
        if (results.every(function (r) { return r.result === "satisfied"; })) return "active";
        return "unknown";
      }
      if (results.some(function (r) { return r.result === "satisfied"; })) return "active";
      if (results.every(function (r) { return r.result === "unsatisfied"; })) return "inactive";
      return "unknown";
    }
    function orVerdicts(verdicts) {
      if (verdicts.some(function (v) { return v === "active"; })) return "active";
      if (verdicts.length && verdicts.every(function (v) { return v === "inactive"; })) return "inactive";
      return "unknown";
    }

    var baseLogic = ability.elements_logic === "and" ? "and" : "or";
    var elementResults = evalSet(ability.elements);
    var verdict = combineVerdicts(elementResults, baseLogic);
    var reasons = elementResults.map(function (r) { return r.reason; });
    if (baseLogic === "and") reasons.push("条件要素は AND で結合される（全条件の成立が必要）");



    var potentialElements = ability.potential_elements || [];
    if (potentialElements.length) {
      var ownerMember = party[ownerIdx] || {};
      var pot = isValid(ownerMember.potential) ? String(ownerMember.potential) : "";
      var potResults = evalSet(potentialElements);
      var potVerdict = combineVerdicts(potResults, "or");
      if (pot === "released") {
        elementResults = elementResults.concat(potResults);
        verdict = orVerdicts([verdict, potVerdict]);
        reasons = reasons.concat(potResults.map(function (r) {
          return "ポテンシャル解放で追加される条件: " + r.reason;
        }));
      } else if (pot === "not_released") {
        reasons.push("ポテンシャル未解放のため、追加条件要素は判定に含めない");
      } else {

        var withPot = orVerdicts([verdict, potVerdict]);
        if (withPot !== verdict) {
          verdict = "unknown";
          reasons.push("ポテンシャルの解放状況が未設定で、解放の有無により判定結果が変わり得るため判定不能");
        } else {
          reasons.push("ポテンシャルの解放状況は未設定だが、判定結果には影響しない");
        }
      }
    }



    var msEntries = ability.mindscape_elements || [];
    msEntries.forEach(function (entry) {
      if (!entry || !entry.elements || !entry.elements.length) return;
      var ownerMs = (party[ownerIdx] && party[ownerIdx].mindscape) || 0;
      if (ownerMs < (Number(entry.min_mindscape) || 0)) return;
      var msResults = evalSet(entry.elements);
      elementResults = elementResults.concat(msResults);
      verdict = orVerdicts([verdict, combineVerdicts(msResults, entry.logic === "and" ? "and" : "or")]);
      reasons = reasons.concat(msResults.map(function (r) {
        return "心象映画による条件変更: " + r.reason;
      }));
    });

    return { verdict: verdict, reasons: reasons, elementResults: elementResults };
  }


  function enemyBreakEligibility(it, items, opts) {
    var effect = it.effect;
    var required = effect.enemy_break_condition;
    if (required !== "broken" && required !== "not_broken") return null;
    var known = (opts.combatConditions || {}).enemyBreakState;
    if (known === "broken" || known === "not_broken") return known === required ? null : "mismatch";
    var opposite = effect.enemy_break_group && items.some(function (other) {
      return other.memberIndex === it.memberIndex &&
        other.effect.enemy_break_group === effect.enemy_break_group &&
        other.effect.enemy_break_condition === "not_broken";
    });
    return required === "not_broken" || opposite ? "unknown" : null;
  }

  function resolveInstances(db, party, savedStates, opts) {
    savedStates = savedStates || {};
    opts = opts || {};
    var items = extractPartyEffects(db, party).map(function (item) {
      var effect = item.effect;
      if (effect.source_type !== "ポテンシャル覚醒" || effect.mindscape_operation !== "replace") return item;
      var member = party[item.memberIndex];
      var level = member.potential === "released" ? member.potentialStage : null;
      var match = pickLeveledValue(db.effect_values?.[effect.effect_id] || [], "potential_stage", level);

      var parameter = match.exact && canonicalUnit(match.row.unit) === canonicalUnit(effect.unit)
        ? match.row.value : null;
      return Object.assign({}, item, { effect: Object.assign({}, effect, { mindscape_parameter: parameter }) });
    });


    var inactiveModifiers = {};
    items.forEach(function (it) {
      var e = it.effect;
      if (e.source_type !== "ポテンシャル覚醒" || !isValid(e.modification_type)) return;
      var pm = party[it.memberIndex] || {};
      if (pm.potential === "not_released") inactiveModifiers[it.instanceId] = true;
    });
    var resolutions = resolveModifications(items, { inactiveModifiers: inactiveModifiers, party: party,
      effectRecords: new Map((db.effects || []).map(function (effect) { return [effect.effect_id, effect]; })) });
    var verdictCache = {};
    function verdictFor(e) {
      var key = abilityKey(e.owner, e.source_name);
      if (!(key in verdictCache)) {
        var ab = findAbility(db, e.owner, e.source_name);
        verdictCache[key] = {
          ability: ab,
          result: evaluateAbility(ab, party, (db && db.agent_master) || {})
        };
      }
      return verdictCache[key];
    }
    var resolved = items.map(function (it, i) {
      var saved = savedStates[it.instanceId];
      var resolution = resolutions[i];
      var change = resolution.mindscapeValue;
      var effect = it.effect;
      if (change && change.operation === "scope") effect = Object.assign({}, effect, { damage_scope: change.scope });
      if (change && change.operation === "max_stacks") effect = Object.assign({}, effect, { max_stacks: change.parameter });
      if (change && change.operation === "replace") effect = Object.assign({}, effect, { value: change.parameter });
      if (party[it.memberIndex]?.potential === "released") {
        if (isValid(effect.potential_scope)) {
          effect = Object.assign({}, effect, { damage_scope: effect.potential_scope });
        }
        if (isValid(effect.potential_trigger)) {
          effect = Object.assign({}, effect, { trigger: effect.potential_trigger });
        }
      }
      var def = defaultInstanceState(effect, opts);
      var savedManual = saved && (!saved.activationOrigin || saved.activationOrigin === "manual") &&
        ["on", "off", "unset"].indexOf(saved.activation) >= 0;
      var state = saved ? {
        activation: savedManual ? saved.activation : def.activation,
        activationOrigin: savedManual ? "manual" : def.activationOrigin,
        stacks: saved.stacks != null ? saved.stacks : def.stacks,
        refStat: saved.refStat !== undefined ? saved.refStat : null,
        refMode: saved.refMode !== undefined && saved.refMode !== null ? saved.refMode : "max",
        refValue: saved.refValue !== undefined ? saved.refValue : null,
        refUnit: saved.refUnit !== undefined ? saved.refUnit : null
      } : def;
      var abilityInfo = null;
      if (activationClass(it.effect) === "additional") {

        var v = verdictFor(it.effect);
        var ovr = (opts.abilityOverrides || {})[abilityKey(it.effect.owner, it.effect.source_name)];
        var hasOverride = ovr === "on" || ovr === "off";
        var released = null; // true: 解放 / false: 未解放 / null: 判定不能
        var manualRelease = false;
        if (v.result.verdict === "active") released = true;
        else if (v.result.verdict === "inactive") released = false;
        else if (hasOverride) { released = ovr === "on"; manualRelease = true; }
        abilityInfo = {
          ability: v.ability, verdict: v.result,
          manual: manualRelease, released: released,
          combatClass: combatActivationClass(it.effect)
        };
        if (released === false) {
          state.activation = "off";
          state.activationOrigin = manualRelease ? "ability_manual" : "ability";
        } else if (released === null) {
          state.activation = "unset";
          state.activationOrigin = "ability_unknown";
        } else {
          var cc = abilityInfo.combatClass;
          if (savedManual) {
            state.activation = saved.activation;
            state.activationOrigin = "manual";
          } else if (cc === "exclusive") {
            state.activation = "unset"; state.activationOrigin = "exclusive";
          } else if (cc === "always") {
            state.activation = "on"; state.activationOrigin = "ability";
          } else if (cc === "break_limited" && opts.breakDefault === "off") {
            state.activation = "off"; state.activationOrigin = "break_setting";
          } else {
            state.activation = "on"; state.activationOrigin = "assumed";
          }
        }
      }




      var potentialInfo = null;
      if (it.effect.source_type === "ポテンシャル覚醒") {
        var pm2 = party[it.memberIndex] || {};
        var pstat = isValid(pm2.potential) ? String(pm2.potential) : "";
        potentialInfo = {
          status: pstat === "released" ? "released"
                : pstat === "not_released" ? "not_released" : "unset",
          stage: isNum(pm2.potentialStage) ? pm2.potentialStage : null
        };
        if (potentialInfo.status === "not_released") {
          state.activation = "off";
          state.activationOrigin = "potential";
        } else if (potentialInfo.status === "unset") {
          state.activation = "unset";
          state.activationOrigin = "potential_unset";
        }
      }
      var minimumPartyCount = effect.party_count_min;
      if (Number.isInteger(minimumPartyCount)) {
        var partyCount = partyCountFor(db, party, effect, it.memberIndex);
        if (partyCount !== null && partyCount < minimumPartyCount) {
          state.activation = "off";
          state.activationOrigin = "party_count";
        } else if (partyCount === null && effect.value_type === "fixed" && state.activation !== "off") {

          state.activation = "unset";
          state.activationOrigin = "party_count";
        }
      }
      if (effect.value_type === "fixed" && effect.opening_stat_context === "activation" &&
          effect.opening_stat_key === "critRateRatio" && isNum(effect.opening_stat_threshold) &&
          state.activation !== "off") {
        var crit = opts.activationStats?.[it.memberIndex]?.critRateRatio;
        if (!isNum(crit) || crit < 0) {
          state.activation = "unset";
          state.activationOrigin = "activation_threshold";
        } else if (crit < effect.opening_stat_threshold) {
          state.activation = "off";
          state.activationOrigin = "activation_threshold";
        }
      }
      if (effect.effect_id === "ZAM-7" && state.activation !== "off" &&
          Number.isInteger(opts.combatConditions?.activeMember) &&
          opts.combatConditions.activeMember !== it.memberIndex) {
        state.activation = "off";
        state.activationOrigin = "active_member";
      }
      var breakEligibility = enemyBreakEligibility(it, items, opts);
      if (breakEligibility && state.activation !== "off") {
        state.activation = breakEligibility === "unknown" ? "unset" : "off";
        state.activationOrigin = "enemy_break_state";
      }
      if (isValid(effect.attack_position_required) && state.activation !== "off") {
        var conditions = opts.combatConditions || {};
        var position = (conditions.attackPositions || {})[it.memberIndex];
        var brokenCounts = effect.broken_satisfies_attack_position === "true";
        if (position !== effect.attack_position_required && !(brokenCounts && conditions.enemyBreakState === "broken")) {
          var known = (position === "rear" || position === "front") &&
            (!brokenCounts || conditions.enemyBreakState === "not_broken");
          state.activation = known ? "off" : "unset";
          state.activationOrigin = "attack_position";
        }
      }
      return {
        effect: effect, memberIndex: it.memberIndex, via: it.via,
        instanceId: it.instanceId, state: state, resolution: resolution,
        ability: abilityInfo, potential: potentialInfo, breakEligibility: breakEligibility
      };
    });

    var activeVariants = Object.create(null);
    resolved.forEach(function (item) {
      var group = item.effect.effect_variant_group;
      if (!isValid(group) || item.state.activation !== "on" || item.resolution.status !== "resolved") return;
      var key = makeInstanceId(item.memberIndex, group);
      if (!activeVariants[key]) activeVariants[key] = [];
      activeVariants[key].push(item);
    });
    Object.keys(activeVariants).forEach(function (key) {
      if (activeVariants[key].length < 2) return;
      activeVariants[key].forEach(function (item) {
        item.state.activation = "unset";
        item.state.activationOrigin = "variant_conflict";
      });
    });
    var byInstanceId = new Map(resolved.map(function (item) { return [item.instanceId, item]; }));
    resolved.forEach(function (item) {
      if (!isValid(item.effect.stack_gate_source) || !isInstanceActive(item)) return;
      var source = byInstanceId.get(makeInstanceId(item.memberIndex, item.effect.stack_gate_source));
      var gate = item.effect.stack_gate_minimum;
      if (gate === "active" || gate === "base_activation" || gate === "reference_fraction") {

        if (!source || (gate !== "base_activation" && source.resolution.status !== "resolved") ||
            source.state.activation !== "on") {
          item.state.activation = source?.state.activation === "off" ? "off" : "unset";
          item.state.activationOrigin = "linked_stack";
        }
        return;
      }
      var cap = source?.effect.max_stacks;
      var current = source?.state.stacks;
      var limit = item.effect.stack_gate_minimum === "max" ? cap : Number(item.effect.stack_gate_minimum);
      var known = source?.resolution.status === "resolved" && Number.isInteger(cap) &&
        cap >= 1 && Number.isInteger(limit) && limit >= 1;
      if (known && source.state.activation === "off") {
        item.state.activation = "off";
      } else if (!known || !isInstanceActive(source) || !Number.isInteger(current)) {
        item.state.activation = "unset";
      } else if (Math.max(0, Math.min(cap, current)) < limit) {
        item.state.activation = "off";
      }
      if (!isInstanceActive(item)) item.state.activationOrigin = "linked_stack";
    });
    return resolved;
  }

  function isInstanceActive(item) {
    return item.state && item.state.activation === "on";
  }


  function validateParty(party) {
    var issues = [];
    var seenAgents = {};
    (party || []).forEach(function (m, i) {
      if (!m) return;
      if (m.agent) {
        if (seenAgents[m.agent] !== undefined) {
          issues.push("同一エージェントの重複編成: " + m.agent +
            "（メンバー" + (seenAgents[m.agent] + 1) + " と メンバー" + (i + 1) + "）");
        } else {
          seenAgents[m.agent] = i;
        }
      }
      var discs = normalizeDiscs(m.discs);
      var total = discs.reduce(function (s, d) { return s + d.count; }, 0);
      if (total > 6) {
        issues.push("メンバー" + (i + 1) + " のディスク合計が " + total + " 枚で上限6枚を超えている");
      }
      if (discs.length > 3) {
        issues.push("メンバー" + (i + 1) + " のディスクセット数が " + discs.length + " で上限3セットを超えている");
      }
    });
    return issues;
  }


  function qualityEligibility(q) {
    if (q === "Q0") return "excluded";
    if (q === "Q3" || q === "Q4") return "eligible";
    return "provisional"; // Q1 / Q2 / 未評価（null）は暫定利用
  }

  function buildAggregationInput(db, party, savedStates, extras) {
    var instances = resolveInstances(db, party, savedStates, extras || {});
    var confirmed = [], uncertain = [], notApplicable = [], warnings = [];




    function promoteReference(base) {
      var app = base.referenceApplication;
      if (!app || app.appliedValue === null || app.appliedValue === undefined) return false;
      if (app.valueKind !== "max_assumed" && app.valueKind !== "manual" && app.valueKind !== "calculated") return false;
      if (base.classification === "unclassified") return false;
      base.value = app.appliedValue;
      base.unit = app.appliedUnit || base.unit;
      base.valueBasis = "reference_" + app.valueKind;
      return true;
    }


    function resolveCtx(member, e, ownerIndex, resolution) {
      return {
        refinement: member.refinement, skillLevel: memberSkillLevel(member),
        coreSkill: member.coreSkill, potentialStage: member.potentialStage,
        agentLevel: member.agentLevel,
        openingStats: extras && extras.openingStats && extras.openingStats[ownerIndex],
        sourceIndex: ownerIndex, stateHolders: extras?.combatConditions?.stateHolders,
        activationStats: extras && extras.activationStats && extras.activationStats[ownerIndex],
        partyCount: partyCountFor(db, party, e, ownerIndex),
        referenceCapMultiplier: resolution.referenceCapMultiplier,
        referenceCapBonus: resolution.referenceCapBonus,
        mindscapeValue: resolution.mindscapeValue,
        values: (db.effect_values && db.effect_values[e.effect_id]) || []
      };
    }

    var dependentReferences = [];
    instances.forEach(function (it) {
      var e = it.effect;
      var q = isValid(e.quality_level) ? String(e.quality_level) : null;
      if (q && !/^Q/.test(q)) q = "Q" + q;
      var base = {
        instanceId: it.instanceId, effect_id: e.effect_id, memberIndex: it.memberIndex,
        owner: e.owner, via: it.via,
        effect_name: isValid(e.effect_name) ? e.effect_name : null,
        classification: classifyEffect(e),
        target_stat: isValid(e.target_stat) ? e.target_stat : null,
        target: isValid(e.target) ? e.target : null,
        trigger: isValid(e.trigger) ? e.trigger : null,

        targetInfo: resolveTarget(e),
        targetType: isValid(e.target_type) ? e.target_type : "unknown",

        ability: it.ability ? {
          verdict: it.ability.verdict.verdict,
          reasons: it.ability.verdict.reasons,
          manual: it.state.activationOrigin === "ability_manual" || !!it.ability.manual,
          activationOrigin: it.state.activationOrigin
        } : null,

        potential: it.potential || null,

        recipientResolution: null,

        stackConflict: null,



        activationClass: activationClass(e),
        combatActivationClass: combatActivationClass(e),
        calculationCategory: isValid(e.calculation_category) ? e.calculation_category : null,

        displayCategory: isValid(e.display_category) ? e.display_category : null,
        aggregationRule: isValid(e.aggregation_rule) ? e.aggregation_rule : null,

        activationOrigin: (it.state && it.state.activationOrigin) || null,

        stackGroupId: isValid(e.stack_group_id) ? e.stack_group_id : null,

        stackGroupKind: isValid(e.stack_group_kind) ? e.stack_group_kind : null,

        maxValueKind: isValid(e.max_value_kind) ? e.max_value_kind : null,

        appliedRecipients: [], unresolvedRecipients: [],
        stackCategories: stackCategoriesOf(e),
        stackResolution: isValid(e.stack_resolution) ? e.stack_resolution : null,
        stackResolutionRule: null,



        damage_scope: isValid(e.damage_scope) ? e.damage_scope
          : (isNA(e.damage_scope) ? NA : null),

        valueType: isValid(e.value_type) ? e.value_type : null,
        levelType: isValid(e.level_type) ? e.level_type : null,
        knownLevel: isValid(e.known_level) ? e.known_level : null,
        value: null, unit: isValid(e.unit) ? canonicalUnit(e.unit) : null,
        valueBasis: null, stacks: it.state.stacks, reason: null,

        valueStatus: "not_evaluated",
        activationStatus: it.state.activation,
        qualityLevel: q,
        resolutionStatus: it.resolution.status,
        aggregationEligibility: qualityEligibility(q),

        source: {
          source_type: isValid(e.source_type) ? e.source_type : null,
          source_name: isValid(e.source_name) ? e.source_name : null,
          required_mindscape: e.required_mindscape,
          modification_name: (it.resolution.sourceModifier?.source_type === "ポテンシャル覚醒"
            ? it.resolution.sourceModifier.effect_name : it.resolution.sourceModifier?.source_name) || null,
          modification_type: it.resolution.sourceModifier?.source_type || null,
          modification_required_mindscape: it.resolution.sourceModifier?.required_mindscape,
          source_url: isValid(e.source_url) ? e.source_url : null,
          verification_status: isValid(e.verification_status) ? e.verification_status : null,
          checked_date: isValid(e.checked_date) ? e.checked_date : null,
          release_version: isValid(e.release_version) ? e.release_version : null
        },
        max_stacks: isNum(e.max_stacks) ? e.max_stacks : null,
        stack_rule: isValid(e.stack_rule) ? e.stack_rule : null,
        reference_stat: isValid(e.reference_stat) ? e.reference_stat : null,
        reference_owner: isValid(e.reference_owner) ? e.reference_owner : null,
        reference_timing: isValid(e.reference_timing) ? e.reference_timing : null,
        conversion_rule: isValid(e.conversion_rule) ? e.conversion_rule : null,
        max_value: isNum(e.max_value) ? e.max_value : (isValid(e.max_value) ? e.max_value : null),

        max_value_unit: null,

        referenceApplication: null,
        coefficient: null, coefficientUnit: null,
        candidateValue: null,
        modification: {
          modification_type: isValid(e.modification_type) ? e.modification_type : null,
          modified_effect_id: isValid(e.modified_effect_id) ? e.modified_effect_id : null,
          modifiesInstanceId: it.resolution.modifiesInstanceId || null,
          modifiedByInstanceIds: it.resolution.modifiedByInstanceIds || []
        }
      };

      var recAgg = resolveRecipients(db, party, it.memberIndex, base.targetInfo,
                                     recipientOptsFor(extras, it.instanceId));
      base.recipientResolution = {
        determinate: recAgg.determinate, indices: recAgg.indices,
        verdicts: recAgg.verdicts, sourceUnresolved: !!recAgg.sourceUnresolved,
        reason: recAgg.reason || null
      };



      Object.keys(recAgg.verdicts || {}).forEach(function (k) {
        if (recAgg.verdicts[k] === "applied") base.appliedRecipients.push(Number(k));
        else if (recAgg.verdicts[k] === "unknown") base.unresolvedRecipients.push(Number(k));
      });
      base.appliedRecipients.sort(function (a, b) { return a - b; });
      base.unresolvedRecipients.sort(function (a, b) { return a - b; });
      if (base.targetType === "entity" && !isValid(e.modified_effect_id)) {
        var memberForEntity = party[it.memberIndex] || {};
        var entityCtx = resolveCtx(memberForEntity, e, it.memberIndex, it.resolution);
        entityCtx.stacks = it.state.stacks;
        var entityValue = resolveExactValue(e, entityCtx);
        base.valueStatus = entityValue.status;
        if (entityValue.status === "fixed" || entityValue.status === "leveled") {
          base.candidateValue = entityValue.value;
          base.unit = entityValue.unit;
        }
        base.reason = "召喚物・特殊エンティティ自身への効果（分離管理）";
        if (it.resolution.status !== "resolved") base.reason += " ／ " + it.resolution.reason;
        base.aggregationEligibility = "excluded";
        base.entitySeparate = true;
        notApplicable.push(base);
        return;
      }

      if (it.potential && it.potential.status === "not_released") {
        base.reason = "ポテンシャル覚醒が未解放のため適用対象外";
        base.aggregationEligibility = "excluded";
        notApplicable.push(base);
        return;
      }
      if (it.potential && it.potential.status === "unset") {
        base.reason = "ポテンシャル覚醒の解放状況が未設定のため未確定（確定集計に含めない）";
        uncertain.push(base);
        return;
      }
      if (it.resolution.status !== "resolved") {
        base.reason = it.resolution.reason;
        base.aggregationEligibility = "excluded";
        notApplicable.push(base);
        if (it.resolution.warning) warnings.push(it.instanceId + ": " + it.resolution.warning);
        return;
      }
      if (it.resolution.kind === "reference_cap_modifier" || it.resolution.kind === "mindscape_modifier") {
        base.reason = it.resolution.reason;
        base.aggregationEligibility = "excluded";
        notApplicable.push(base);
        return;
      }
      if (it.state.activationOrigin === "variant_conflict") {
        base.reason = "同じ効果の複数形態が選択されているため保留";
        uncertain.push(base);
        return;
      }
      if (it.breakEligibility === "unknown" && it.state.activation === "unset") {
        base.reason = "対象の敵がブレイク中かを確定できないため保留";
        uncertain.push(base);
        return;
      }
      if (it.state.activationOrigin === "attack_position") {
        base.reason = it.state.activation === "unset" ? "攻撃方向または敵のブレイク状態が未確定"
          : "必要な攻撃方向と一致しない";
        (it.state.activation === "unset" ? uncertain : notApplicable).push(base);
        return;
      }
      if (it.state.activationOrigin === "activation_threshold") {
        base.reason = it.state.activation === "unset" ? "発動時の会心率が未入力"
          : "発動時の会心率が必要値に達していない";
        (it.state.activation === "unset" ? uncertain : notApplicable).push(base);
        return;
      }
      if (it.state.activationOrigin === "linked_stack") {
        base.reason = it.state.activation === "unset" ? "参照元の重数が未確定"
          : "参照元の重数が発動条件に達していない";
        (it.state.activation === "unset" ? uncertain : notApplicable).push(base);
        return;
      }
      if (!isInstanceActive(it)) {
        if (it.breakEligibility === "mismatch") {
          base.reason = "対象の敵のブレイク状態が発動条件と一致しない";
        } else if (it.state.activationOrigin === "party_count") {
          base.reason = "条件に一致する編成メンバーが必要人数に達していない";
        } else if (it.ability) {

          if (it.ability.verdict.verdict === "inactive" && !it.ability.manual) {
            base.reason = "追加能力の編成条件を満たしていない（自動判定）";
          } else if (it.ability.verdict.verdict === "unknown" && !it.ability.manual) {
            base.reason = "追加能力の編成条件が判定不能のため未確定";
          } else if (it.state.activation === "unset") {
            base.reason = "追加能力は解放済みだが、この効果の戦闘側の発動分類が未確定のため未確定";
          } else {
            base.reason = "追加能力は解放済みだが、この効果の戦闘中の発動条件は未成立（未発動）";
          }
        } else {
          base.reason = it.state.activation === "off" ? "条件付き効果が無効（OFF）" : "発動条件が未設定";
        }
        notApplicable.push(base);
        return;
      }
      if (q === "Q0") {
        base.reason = "品質段階Q0（未取得・矛盾あり）のため通常の集計対象から除外";
        base.aggregationEligibility = "excluded";
        notApplicable.push(base);
        return;
      }
      if (e.stack_gate_minimum === "reference_fraction") {
        dependentReferences.push({ entry: base, source: makeInstanceId(it.memberIndex, e.stack_gate_source),
          fraction: e.value });
        return;
      }
      var member = party[it.memberIndex] || {};
      var ctx = resolveCtx(member, e, it.memberIndex, it.resolution);
      ctx.stacks = it.state.stacks;
      var r = resolveExactValue(e, ctx);
      base.valueStatus = r.status;
      if (r.status === "fixed" || r.status === "leveled") {
        base.valueBasis = r.status === "fixed" ? "fixed" : "leveled:" + r.levelType + "=" + r.level;


        var vtUnknown = isValid(e.value_type) && e.value_type === "unknown";
        if (base.classification === "unclassified" || vtUnknown) {
          base.candidateValue = r.value;
          base.reason = vtUnknown
            ? "value_type=unknown（レベル依存性が未確認）のため確定集計対象に含めない。登録数値は参考値として保持する"
              + (base.classification === "unclassified" ? "。あわせて適用対象も不明" : "")
            : "適用対象が不明（未分類）のため確定集計対象に含めない";
          uncertain.push(base);
        } else {
          base.value = r.value; base.unit = r.unit;
          confirmed.push(base);
        }
      } else if (r.status === "reference") {
        base.coefficient = (r.coefficient !== undefined) ? r.coefficient : null;
        base.coefficientUnit = (r.coefficientUnit !== undefined) ? r.coefficientUnit : null;

        base.referenceApplication = summarizeReferenceApplication(
          resolveReferenceApplication(e, ctx, it.state));
        base.max_value = base.referenceApplication.maxValue;
        base.max_value_unit = base.referenceApplication.maxValueUnit;
        if (promoteReference(base)) {
          confirmed.push(base);
        } else {
          base.reason = isNum(e.whole_seconds_input_max)
            ? "早期終了時の残り時間が未指定、または確認済みの整数秒の範囲外です"
            : "ステータス参照型。適用値（最大値仮定・手動指定）が無いため確定値にできない（係数は coefficient に保持）";
          if (["F-3", "R-1-BASE-COMPARISON"].includes(e.effect_id)) {
            var app = base.referenceApplication;
            if (app.valueKind === "calc_input_missing") {
              base.reason = (e.effect_id === "F-3" ? "開幕異常掌握" : "比較用の異常マスタリー") + "が未入力";
            } else if (app.valueKind === "max_unknown") {
              base.reason = "最大値仮定に使える登録値なし。詳細設定で「参照実値」を選択";
            } else if (app.valueKind === "calc_unavailable") {
              base.reason = "参照の計算条件が未確定";
            } else if (app.valueKind === "manual_unset") {
              base.reason = "手動指定の効果量が未入力";
            }
          }
          uncertain.push(base);
        }
      } else if (r.status === "leveled_reference") {


        base.coefficient = (r.coefficient !== undefined) ? r.coefficient : null;
        base.coefficientUnit = (r.coefficientUnit !== undefined) ? r.coefficientUnit : null;


        base.max_value_unit = (r.maxValueUnit !== undefined) ? r.maxValueUnit : null;
        base.referenceApplication = summarizeReferenceApplication(
          resolveReferenceApplication(e, ctx, it.state));
        base.max_value = base.referenceApplication.maxValue;
        if (promoteReference(base)) {
          confirmed.push(base);
        } else {
          base.reason = "レベル依存参照型（" + r.levelType + "=" + r.level + "）。指定レベルの係数を coefficient に保持するが、適用値が無いため確定値にできない";
          uncertain.push(base);
        }
      } else if (r.status === "missing_level") {
        if (r.levelType === "core_skill_party_count") {
          base.reason = "コア段階と編成人数の組み合わせに対応する値が未確定";
          uncertain.push(base);
          return;
        }

        base.reason = r.levelType === "party_count"
          ? (r.level === null || r.level === undefined
              ? "編成人数依存の効果量が未確定（編成の文脈がない）"
              : "編成人数（" + r.level + "名）に対応する段階値が未登録")
          : "指定レベル（" + (r.level === null ? "文脈なし" : r.level) + "）の値が未取得";
        uncertain.push(base);
      } else {
        base.reason = r.reason || "効果量が未取得";
        uncertain.push(base);
      }
    });

    var confirmedById = new Map(confirmed.map(function (entry) { return [entry.instanceId, entry]; }));
    dependentReferences.forEach(function (dependency) {
      var entry = dependency.entry;
      var source = confirmedById.get(dependency.source);
      if (!source || !isNum(source.value) || !isNum(dependency.fraction) || dependency.fraction <= 0 ||
          source.unit !== entry.unit || source.calculationCategory !== entry.calculationCategory ||
          source.aggregationRule !== "additive" || source.stackGroupId) {
        entry.reason = "元の参照効果の適用値が未確定";
        uncertain.push(entry);
        return;
      }
      entry.appliedRecipients = entry.appliedRecipients.filter(function (recipient) {
        return source.appliedRecipients.includes(recipient);
      });
      if (!entry.appliedRecipients.length) {
        entry.reason = entry.unresolvedRecipients.length ? "受益者ごとの距離が未指定" : "距離条件を満たす受益者なし";
        (entry.unresolvedRecipients.length ? uncertain : notApplicable).push(entry);
        return;
      }
      entry.value = source.value * dependency.fraction;
      entry.coefficient = dependency.fraction;
      entry.valueStatus = "reference";
      entry.valueBasis = source.valueBasis;
      confirmed.push(entry);
    });










    (function () {
      var byGroup = {};
      confirmed.forEach(function (entry) {
        if (!entry.stackGroupId) return;
        if (!byGroup[entry.stackGroupId]) byGroup[entry.stackGroupId] = [];
        byGroup[entry.stackGroupId].push(entry);
      });
      Object.keys(byGroup).forEach(function (gid) {
        var g = byGroup[gid];
        if (g.length < 2) return;
        g.forEach(function (entry) {
          var others = g.filter(function (o) { return o !== entry; });
          var mine = {};
          (entry.appliedRecipients || []).forEach(function (m) { mine[m] = true; });
          var overlap = {};
          others.forEach(function (o) {
            (o.appliedRecipients || []).forEach(function (m) {
              if (mine[m]) overlap[m] = true;
            });
          });
          var conflictingRecipients = Object.keys(overlap)
            .map(function (k) { return Number(k); })
            .sort(function (a, b) { return a - b; });

          var enemyTarget = entry.targetType === "enemy" &&
            others.some(function (o) { return o.targetType === "enemy"; });
          if (!conflictingRecipients.length && !enemyTarget) return;







          var groupRules = [];
          var blankRuleCount = 0;
          g.forEach(function (o) {
            if (o.stackResolution) {
              if (groupRules.indexOf(o.stackResolution) < 0) {
                groupRules.push(o.stackResolution);
              }
            } else {
              blankRuleCount++;
            }
          });
          var rulesMixed = groupRules.length > 1 ||
            (groupRules.length === 1 && blankRuleCount > 0);
          var groupRule = (groupRules.length === 1 && blankRuleCount === 0)
            ? groupRules[0] : null;
          var autoResolvable = !rulesMixed &&
            (groupRule === "max_only" || groupRule === "min_only");
          entry.stackConflict = {
            unresolved: !autoResolvable,
            groupId: gid,
            resolutionRule: groupRule,


            rulesMixed: rulesMixed,
            rulesIncomplete: blankRuleCount > 0,
            groupRules: groupRules.slice(),
            withInstanceIds: others
              .filter(function (o) {
                if (enemyTarget && o.targetType === "enemy") return true;
                return (o.appliedRecipients || []).some(function (m) { return mine[m]; });
              })
              .map(function (o) { return o.instanceId; }),
            conflictingRecipients: conflictingRecipients,
            enemyTarget: enemyTarget,
            note: autoResolvable
              ? "重複制限グループ（" + gid + "）の競合。解決規則（" + groupRule +
                "）が登録されているため、集計段階で解決する"
              : rulesMixed
                ? "重複制限グループ（" + gid + "）の解決規則が混在する、または一部が未登録（" +
                  groupRules.join(" / ") + (blankRuleCount > 0 ? " / 未登録あり" : "") +
                  "）ため、重なる適用先については合算しない"
                : "重複制限グループ（" + gid + "）の解決規則が未確認のため、" +
                  "重なる適用先については合算しない（重ならない対象への適用は保持する）"
          };
          if (autoResolvable) entry.stackResolutionRule = groupRule;
        });
      });
    })();


    var manual = (extras && extras.manualEffects) || [];
    manual.forEach(function (m) {
      var numVal = (m.value === "" || m.value === null || m.value === undefined) ? null : Number(m.value);
      if (numVal !== null && isNaN(numVal)) numVal = null;

      var cvM = toCanonicalValue(numVal, m.unit || null);
      numVal = cvM.value;





      var manualScope = isValid(m.damageScope) ? m.damageScope : null;
      var derivedCat = deriveCalculationCategory(m.targetStat || null, cvM.unit || null, manualScope);
      var chosenCat = isValid(m.calculationCategory) ? m.calculationCategory : null;
      var manualCategory = chosenCat || (derivedCat ? derivedCat.category : null);
      var manualRule = chosenCat
        ? (isValid(m.aggregationRule) ? m.aggregationRule : defaultRuleForCategory(chosenCat))
        : (derivedCat ? derivedCat.rule : null);
      var manualDisplay = null;
      if (isValid(m.targetStat) && ["ratio", "Pt", "倍率"].indexOf(cvM.unit || "") >= 0) {
        manualDisplay = m.targetStat + "|" + cvM.unit;
      }
      var entry = {
        instanceId: "manual:" + m.id, effect_id: null, memberIndex: null,
        owner: "外部バフ・デバフ（手動）", via: "manual",
        effect_name: (m.name || "") + "（手動追加）",
        classification: "manual",
        target_stat: m.targetStat || null,
        target: m.target || null,


        targetInfo: { type: isValid(m.targetType) ? m.targetType : "unknown" },
        targetType: isValid(m.targetType) ? m.targetType : "unknown",
        ability: null, potential: null, recipientResolution: null, stackConflict: null,
        activationClass: null, combatActivationClass: null,

        calculationCategory: manualCategory, displayCategory: manualDisplay,
        aggregationRule: manualRule, activationOrigin: "manual", manual: true,
        stackGroupId: null, maxValueKind: null,
        appliedRecipients: [], unresolvedRecipients: [],
        stackCategories: [], stackResolution: null, stackResolutionRule: null,
        damage_scope: manualScope,

        unitMismatch: null,
        valueType: null, levelType: null, knownLevel: null,
        value: null, unit: cvM.unit || null,
        valueBasis: numVal !== null ? "manual" : null, stacks: null, reason: null,
        valueStatus: "manual",
        activationStatus: "on",
        qualityLevel: null,
        resolutionStatus: "resolved",
        aggregationEligibility: "provisional",
        source: {
          source_type: "手動入力", source_name: null, source_url: null,
          verification_status: null, checked_date: null, release_version: null
        },
        max_stacks: null, stack_rule: null,
        reference_stat: null, reference_owner: null, reference_timing: null,
        conversion_rule: null, max_value: null, max_value_unit: null,
        referenceApplication: null,
        coefficient: null, coefficientUnit: null, candidateValue: null,
        modification: {
          modification_type: null, modified_effect_id: null,
          modifiesInstanceId: null, modifiedByInstanceIds: []
        }
      };



      (function () {
        var filled = [];
        (party || []).forEach(function (m, i) { if (m && m.agent) filled.push(i); });
        var verdicts = {}, determinate = false, reason = null;
        if (entry.targetType === "all_members") {
          filled.forEach(function (i) { verdicts[i] = "applied"; });
          entry.appliedRecipients = filled.slice();
          determinate = true;
        } else if (entry.targetType === "enemy") {
          determinate = true;
        } else if (entry.targetType === "selected_member" &&
                   m.targetMemberIndex !== null && m.targetMemberIndex !== undefined &&
                   filled.indexOf(Number(m.targetMemberIndex)) >= 0) {

          var sel = Number(m.targetMemberIndex);
          filled.forEach(function (i) { verdicts[i] = i === sel ? "applied" : "excluded"; });
          entry.appliedRecipients = [sel];
          determinate = true;
        } else if (entry.targetType === "selected_member") {
          filled.forEach(function (i) { verdicts[i] = "unknown"; });
          entry.unresolvedRecipients = filled.slice();
          entry.targetUnresolved = true;
          reason = "手動バフの指定メンバーが未指定（または編成にいない）ため適用先を確定できない";
        } else {
          filled.forEach(function (i) { verdicts[i] = "unknown"; });
          entry.unresolvedRecipients = filled.slice();
          reason = "手動バフは発生元・指定先が無いため適用先を確定できない";
        }
        entry.recipientResolution = {
          determinate: determinate,
          indices: determinate && entry.targetType !== "enemy" ? filled.slice() : [],
          verdicts: verdicts, sourceUnresolved: false, reason: reason
        };
      })();

      var unitMismatch = validateCategoryUnit(manualCategory, cvM.unit || null);
      if (numVal !== null && unitMismatch) {
        entry.unitMismatch = unitMismatch;
        entry.candidateValue = numVal;
        entry.reason = "計算区分（" + unitMismatch.category + "）と入力単位（" +
          unitMismatch.unit + "）が不整合のため、確定集計対象に含めない" +
          "（整合する単位: " + unitMismatch.expected.join(" / ") + "）";
        uncertain.push(entry);
      } else if (numVal !== null && entry.targetType !== "unknown" && !entry.targetUnresolved) {
        entry.value = numVal;
        confirmed.push(entry);
      } else if (numVal !== null) {
        entry.candidateValue = numVal;
        entry.reason = entry.targetUnresolved
          ? "手動追加された外部バフだが指定メンバーを確定できないため、確定集計対象に含めない"
          : "手動追加された外部バフだが適用対象が不明のため、確定集計対象に含めず全員へも自動適用しない";
        uncertain.push(entry);
      } else {
        entry.reason = "手動追加された外部バフだが数値が未入力";
        uncertain.push(entry);
      }
    });

    return { confirmed: confirmed, uncertain: uncertain, notApplicable: notApplicable, warnings: warnings };
  }


  function abilityCoverage(db, party) {
    var out = [];
    var abilities = (db && db.additional_abilities) || [];
    (party || []).forEach(function (m, mi) {
      if (!m || !m.agent) return;
      abilities.forEach(function (a) {
        if (!a || a.owner !== m.agent) return;
        var verdict = evaluateAbility(a, party, (db && db.agent_master) || {});
        var status = isValid(a.components_status) ? a.components_status
          : ((a.component_ids && a.component_ids.length) ? "recorded" : "not_recorded");
        out.push({
          ability_id: a.ability_id, owner: a.owner, memberIndex: mi,
          source_name: isValid(a.source_name) ? a.source_name : null,
          verdict: verdict.verdict, reasons: verdict.reasons,
          componentsStatus: status,
          componentIds: a.component_ids || []
        });
      });
    });
    return out;
  }


  function summarizeAggregationByCategory(agg) {
    var members = {}, enemyMap = {}, enemyList = [], unassigned = 0;
    function bucket(map, key) {
      if (!map[key]) map[key] = [];
      return map[key];
    }
    ((agg && agg.confirmed) || []).forEach(function (entry) {


      var cat = entry.displayCategory || entry.calculationCategory || "（区分未登録）";
      if (entry.targetType === "enemy") {
        bucket(enemyMap, cat).push({ entry: entry, conflict: !!entry.stackConflict });
        return;
      }
      var applied = entry.appliedRecipients || [];
      if (!applied.length) { unassigned++; return; }
      applied.forEach(function (mi) {
        if (!members[mi]) members[mi] = { map: {}, uncertainCount: 0 };
        var conflict = !!entry.stackConflict &&
          (entry.stackConflict.conflictingRecipients || []).indexOf(mi) >= 0;
        bucket(members[mi].map, cat).push({ entry: entry, conflict: conflict });
      });
    });

    ((agg && agg.uncertain) || []).forEach(function (entry) {
      (entry.unresolvedRecipients || []).forEach(function (mi) {
        if (!members[mi]) members[mi] = { map: {}, uncertainCount: 0 };
        members[mi].uncertainCount++;
      });
    });
    function toList(map) {
      return Object.keys(map).sort().map(function (cat) {
        return { category: cat, entries: map[cat] };
      });
    }
    var outMembers = {};
    Object.keys(members).forEach(function (mi) {
      outMembers[mi] = { categories: toList(members[mi].map),
                         uncertainCount: members[mi].uncertainCount };
    });
    Object.keys(enemyMap).forEach(function (cat) {
      enemyList.push({ category: cat, entries: enemyMap[cat] });
    });
    enemyList.sort(function (a, b) { return a.category < b.category ? -1 : 1; });
    return { members: outMembers, enemy: { categories: enemyList },
             unassignedCount: unassigned };
  }


  var STAT_INPUT_DEFS = [
    { key: "hp", label: "基礎HP", kind: "flat", aliases: ["HP"] },
    { key: "atk", label: "基礎攻撃力", kind: "flat", aliases: ["攻撃力"] },
    { key: "def", label: "基礎防御力", kind: "flat", aliases: ["防御力"] },
    { key: "impact", label: "衝撃力", kind: "flat" },
    { key: "anomalyProficiency", label: "異常マスタリー", kind: "flat", en: "Anomaly Proficiency" },
    { key: "anomalyMastery", label: "異常掌握", kind: "flat", en: "Anomaly Mastery" },
    { key: "critRate", label: "会心率", kind: "ratio" },
    { key: "critDmg", label: "会心ダメージ", kind: "ratio" },
    { key: "penRatio", label: "貫通率", kind: "ratio" },
    { key: "pen", label: "貫通値", kind: "flat" },
    { key: "energyRegen", label: "エネルギー自動回復", kind: "flat" }
  ];

  function statDefByLabel(label) {
    if (!label) return null;
    var s = String(label).trim();
    for (var i = 0; i < STAT_INPUT_DEFS.length; i++) {
      var d = STAT_INPUT_DEFS[i];
      if (s === d.label || s === d.key || (d.en && s === d.en)) return d;
      if (d.aliases && d.aliases.indexOf(s) >= 0) return d;
    }
    return null;
  }

  function emptyStatInputs() {
    var blank = {};
    STAT_INPUT_DEFS.forEach(function (d) { blank[d.key] = null; });
    var discs = [];
    for (var i = 0; i < 6; i++) {
      discs.push({
        main: { name: "", value: null, unit: "" },
        subs: [
          { name: "", value: null, unit: "" }, { name: "", value: null, unit: "" },
          { name: "", value: null, unit: "" }, { name: "", value: null, unit: "" }
        ]
      });
    }
    return {



      mode: "components",
      level: null,
      total: Object.assign({}, blank),
      base: Object.assign({}, blank),
      engineBaseAtk: null,
      engineAdvanced: { name: "", value: null, unit: "" },
      discs: discs
    };
  }


  function summarizeStatInputs(member) {
    var si = (member && member.statInputs) || emptyStatInputs();
    var mode = si.mode === "total" ? "total" : "components";
    var stats = {}, unmatched = [];
    STAT_INPUT_DEFS.forEach(function (d) { stats[d.key] = { label: d.label, kind: d.kind, total: null, parts: [] }; });
    function addPart(key, source, value, unit) {
      if (value === null || value === undefined || value === "" || isNaN(Number(value))) return;
      stats[key].parts.push({ source: source, value: Number(value), unit: unit || "" });
    }
    function addNamed(source, name, value, unit) {
      if (value === null || value === undefined || value === "") return;
      var def = statDefByLabel(name);
      if (!def) { unmatched.push({ source: source, name: name || "", value: value, unit: unit || "" }); return; }

      var unitKind = unit === "ratio" ? "ratio" : "flat";
      if (unitKind !== def.kind) { unmatched.push({ source: source, name: name, value: value, unit: unit || "" }); return; }
      addPart(def.key, source, value, unit);
    }
    if (mode === "total") {
      STAT_INPUT_DEFS.forEach(function (d) {
        addPart(d.key, "装備効果込み（直接入力）", si.total ? si.total[d.key] : null, d.kind === "ratio" ? "ratio" : "Pt");
      });
    } else {
      STAT_INPUT_DEFS.forEach(function (d) {
        addPart(d.key, "基礎（素）", si.base ? si.base[d.key] : null, d.kind === "ratio" ? "ratio" : "Pt");
      });
      addPart("atk", "音動機・基礎攻撃力", si.engineBaseAtk, "Pt");
      if (si.engineAdvanced) addNamed("音動機・上級ステータス", si.engineAdvanced.name, si.engineAdvanced.value, si.engineAdvanced.unit);
      (si.discs || []).forEach(function (disc, i) {
        if (!disc) return;
        if (disc.main) addNamed("ディスク" + (i + 1) + "・メイン", disc.main.name, disc.main.value, disc.main.unit);
        (disc.subs || []).forEach(function (sub, j) {
          if (sub) addNamed("ディスク" + (i + 1) + "・サブ" + (j + 1), sub.name, sub.value, sub.unit);
        });
      });
    }
    STAT_INPUT_DEFS.forEach(function (d) {
      var st = stats[d.key];
      if (st.parts.length) {
        st.total = st.parts.reduce(function (s, p) { return s + p.value; }, 0);
      }
    });
    return { mode: mode, level: (si.level === undefined ? null : si.level), stats: stats, unmatched: unmatched };
  }


  var ENEMY_ATTRIBUTES = ["物理", "炎", "氷", "電気", "エーテル", "風", "流明", "燎源"];

  function emptyEnemyInputs() {
    var res = {};
    ENEMY_ATTRIBUTES.forEach(function (a) { res[a] = null; });
    return {
      defense: null,                 // 敵防御力
      resistances: res,              // 属性別耐性（ratio 小数。未入力は null）
      staggerMultiplier: null,       // 基礎ブレイク弱体倍率（ratio 小数）
      staggerState: "unset",         // ブレイク状態: unset | staggered | normal
      stageBuffs: []                 // ステージ固有バフ: [{ name, value, unit, note }]
    };
  }

  function summarizeEnemyInputs(enemy) {
    var e = enemy || emptyEnemyInputs();
    function num(v) { return (v === null || v === undefined || v === "" || isNaN(Number(v))) ? null : Number(v); }
    var res = {};
    ENEMY_ATTRIBUTES.forEach(function (a) { res[a] = num(e.resistances ? e.resistances[a] : null); });
    return {
      defense: num(e.defense),
      resistances: res,
      staggerMultiplier: num(e.staggerMultiplier),
      staggerState: e.staggerState || "unset",
      stageBuffs: (e.stageBuffs || []).map(function (b) {
        return { name: b.name || "", value: num(b.value), unit: b.unit || "", note: b.note || "" };
      })
    };
  }


  function buildResultView(db, party, savedStates, extras) {
    extras = extras || {};
    var agg = buildAggregationInput(db, party, savedStates, extras);
    var enemy = summarizeEnemyInputs(extras.enemy);
    function forMember(list, mi) {
      return list.filter(function (x) { return x.memberIndex === mi || x.memberIndex === null || x.memberIndex === undefined; });
    }
    function groupOf(entry) {
      if (entry.classification === "enemy") return "enemyDebuffs";
      if (entry.classification === "ally") return "allyBuffs";
      if (entry.classification === "special") return "specialEffects";
      return "ownBuffs"; // self / engine / disc / mindscape / manual
    }
    var members = (party || []).map(function (m, mi) {
      var view = {
        memberIndex: mi,
        agent: (m && m.agent) || "",
        statSummary: summarizeStatInputs(m || {}),
        ownBuffs: [], allyBuffs: [], enemyDebuffs: [], specialEffects: [],
        uncertain: [], excluded: []
      };
      forMember(agg.confirmed, mi).forEach(function (x) { view[groupOf(x)].push(x); });
      view.uncertain = forMember(agg.uncertain, mi);
      view.excluded = forMember(agg.notApplicable, mi);
      return view;
    });
    return {
      members: members,
      enemy: enemy,
      warnings: agg.warnings,

      agg: agg,
      engineResult: aggregateStats(agg, null),
      engineConnected: true
    };
  }




  function resolveTarget(e) {
    function v(key) { return e && isValid(e[key]) ? e[key] : null; }
    return {
      type: v("target_type") || "unknown",
      includesSelf: e && e.target_includes_self === "true" ? true
        : e && e.target_includes_self === "false" ? false : null,
      attribute: v("target_attribute"),
      role: v("target_role"),
      excludeRole: v("target_exclude_role"),
      agent: v("target_agent"),
      excludedAgent: v("target_excluded_agent"),
      activeOnly: !!(e && e.target_active_only === "true"),
      selector: v("target_selector"),
      condition: v("target_condition"),
      conditionsAll: v("target_condition_all")?.split("|") || [],
      effectId: v("effect_id"),
      attackerCondition: v("attacker_condition"),
      attackTargetCondition: v("attack_target_condition"),

      entity: v("target_entity")
    };
  }


  function effectTargetScope(e) {
    var t = resolveTarget(e).type;
    if (t === "self" || t === "self_and_entity") return "self";
    if (t === "enemy") return "enemy";
    if (t === "entity") return "entity";
    if (t === "unknown") return "unknown";
    return "allies";
  }


  function recipientOptsFor(extras, instanceId) {
    var cc = (extras && extras.combatConditions) || {};
    return {
      activeMember: (cc.activeMember === 0 || cc.activeMember) ? cc.activeMember : null,
      stateHolders: cc.stateHolders || {},
      selectedMember: (cc.selectedTargets && instanceId &&
                       (cc.selectedTargets[instanceId] === 0 || cc.selectedTargets[instanceId]))
        ? cc.selectedTargets[instanceId] : null
    };
  }


  function resolveRecipients(db, party, sourceIndex, info, opts) {
    party = party || [];
    opts = opts || {};
    var filled = [];
    party.forEach(function (m, i) { if (m && m.agent) filled.push(i); });
    function verdictMap(fn) {
      var v = {};
      filled.forEach(function (i) { v[i] = fn(i); });
      return v;
    }
    function finish(verdicts, reason, finishOpts) {
      var indices = filled.filter(function (i) { return verdicts[i] === "applied"; });




      var sourceBlocks = !finishOpts || finishOpts.sourceUnknownBlocks !== false;
      var determinate = filled.every(function (i) {
        if (verdicts[i] !== "unknown") return true;
        return i === sourceIndex && !sourceBlocks;
      });
      return { indices: indices, determinate: determinate, verdicts: verdicts,
               sourceUnresolved: verdicts[sourceIndex] === "unknown",
               reason: reason || null };
    }
    var t = info.type;
    if (t === "self") return finish(verdictMap(function (i) { return i === sourceIndex ? "applied" : "excluded"; }));
    if (t === "enemy" || t === "entity") return finish(verdictMap(function () { return "excluded"; }));
    if (t === "self_and_entity") return finish(verdictMap(function (i) { return i === sourceIndex ? "applied" : "excluded"; }));
    if (["OR-003", "OR-005", "OR-007"].includes(info.effectId)) {
      var focusHolders = opts.stateHolders?.["フォーカス"];
      if (!Array.isArray(focusHolders)) {
        return finish(verdictMap(function () { return "unknown"; }), "フォーカスの所持者が未指定");
      }
      return finish(verdictMap(function (i) { return focusHolders.includes(i) ? "applied" : "excluded"; }));
    }
    if (t === "all_members" || t === "all_members_and_entity") {
      return finish(verdictMap(function () { return "applied"; }));
    }
    if (t === "other_members") {
      return finish(verdictMap(function (i) { return i === sourceIndex ? "excluded" : "applied"; }));
    }
    if (t === "self_and_active_member") {

      var am = opts.activeMember;
      if (am !== null && am !== undefined && filled.indexOf(am) >= 0) {
        return finish(verdictMap(function (i) {
          return (i === sourceIndex || i === am) ? "applied" : "excluded";
        }));
      }
      return finish(verdictMap(function (i) { return i === sourceIndex ? "applied" : "unknown"; }),
        "出場メンバーが未設定のため、出場メンバー側の適用先を確定できない");
    }
    if (t === "self_and_selected_member") {
      var recipient = opts.selectedMember;
      var known = recipient !== sourceIndex && filled.includes(recipient);
      return finish(verdictMap(function (i) {
        if (i === sourceIndex) return "applied";
        return known ? (i === recipient ? "applied" : "excluded") : "unknown";
      }), known ? null : "付与時に支援等で入場した味方が未指定");
    }
    if (t === "selected_member") {
      var sel = opts.selectedMember;
      if (sel !== null && sel !== undefined && filled.indexOf(sel) >= 0) {
        return finish(verdictMap(function (i) { return i === sel ? "applied" : "excluded"; }));
      }
      return finish(verdictMap(function () { return "unknown"; }),
        "対象メンバーが未設定のため、適用先を確定できない");
    }
    if (t === "active_member") {
      var am2 = opts.activeMember;
      if (am2 !== null && am2 !== undefined && filled.indexOf(am2) >= 0) {
        return finish(verdictMap(function (i) { return i === am2 ? "applied" : "excluded"; }));
      }
      return finish(verdictMap(function () { return "unknown"; }),
        "出場メンバーが未設定のため、適用先を確定できない");
    }
    var seedConditions = opts.stateHolders || {};
    var assault = seedConditions["強襲状態（自身）"];
    var counter = seedConditions["対攻状態"];
    var explicitSeed = Array.isArray(assault) || Array.isArray(counter);
    if (explicitSeed && ["SE-1", "SE-2"].includes(info.effectId)) {
      return finish(verdictMap(function (i) {
        if (i !== sourceIndex) return "excluded";
        return !Array.isArray(assault) ? "unknown" : assault.includes(i) ? "applied" : "excluded";
      }));
    }
    if (info.selector === "other_role_highest_initial_atk") {
      var masters = (db && db.agent_master) || {};
      var unknown = filled.some(function (i) {
        return i !== sourceIndex && !isValid((masters[party[i].agent] || {}).role);
      });
      var candidates = filled.filter(function (i) {
        return i !== sourceIndex && (masters[party[i].agent] || {}).role === info.role;
      });

      var partner = !unknown && candidates.length === 1 ? candidates[0] : null;
      var possible = candidates.length > 0 || unknown;
      if (explicitSeed && ["SE-3", "SE-4", "SE-5"].includes(info.effectId)) {
        var encirclement = info.effectId === "SE-5";
        var noAssault = encirclement && Array.isArray(assault) && !assault.includes(sourceIndex);
        var noCounter = Array.isArray(counter) && !candidates.some(function (i) { return counter.includes(i); });
        return finish(verdictMap(function (i) {
          if (noAssault || noCounter || !possible) return "excluded";
          if ((!encirclement || i !== sourceIndex) && !candidates.includes(i)) return "excluded";
          if (i !== sourceIndex && Array.isArray(counter) && !counter.includes(i)) return "excluded";
          if (partner === null || !Array.isArray(counter) || (encirclement && !Array.isArray(assault))) return "unknown";
          if (!counter.includes(partner)) return "excluded";
          return i === partner || (encirclement && i === sourceIndex) ? "applied" : "excluded";
        }), "正規兵または強襲・対攻の状態が未確定");
      }
      return finish(verdictMap(function (i) {
        var role = (masters[party[i].agent] || {}).role;
        if (i === sourceIndex && (!info.includesSelf || !possible)) return "excluded";
        if (i !== sourceIndex && isValid(role) && role !== info.role) return "excluded";
        if (info.activeOnly && opts.activeMember != null && opts.activeMember !== i) return "excluded";
        if (i === sourceIndex && (info.activeOnly && opts.activeMember == null || !candidates.length)) return "unknown";
        if (i === sourceIndex) return "applied";
        if (partner === null || (info.activeOnly && opts.activeMember == null)) return "unknown";
        return i === partner ? "applied" : "excluded";
      }), "正規兵または操作中メンバーを確定できない場合は保留");
    }
    if (t === "filtered_members") {
      var hasProfile = !!(info.role || info.attribute || info.agent || info.excludeRole || info.excludedAgent);
      if (!hasProfile && !info.condition && !info.conditionsAll?.length && !info.activeOnly) {
        return finish(verdictMap(function () { return "unknown"; }));
      }
      var master = (db && db.agent_master) || {};
      function evalProfile(i) {

        var prof = master[party[i].agent] || null;
        var unknown = false;
        if (info.role) {
          if (!prof || !isValid(prof.role)) unknown = true;
          else if (prof.role !== info.role) return "excluded";
        }
        if (info.attribute) {
          if (!prof || !isValid(prof.attribute)) unknown = true;
          else if (prof.attribute !== info.attribute) return "excluded";
        }
        if (info.excludeRole) {

          if (!prof || !isValid(prof.role)) unknown = true;
          else if (prof.role === info.excludeRole) return "excluded";
        }
        if (info.excludedAgent && party[i].agent === info.excludedAgent) return "excluded";
        if (info.agent && party[i].agent !== info.agent) return "excluded";
        return unknown ? "unknown" : "applied";
      }
      var holderMap = opts.stateHolders || {};
      var conditions = info.conditionsAll || [];

      if (!conditions.some(function (key) { return Array.isArray(holderMap[key]); })) {
        conditions = info.condition ? [info.condition] : conditions;
      }
      var holderSets = conditions.map(function (key) { return holderMap[key]; });
      var missingHolderSet = holderSets.some(function (set) { return !Array.isArray(set); });
      var verdicts = verdictMap(function (i) {
        var v = hasProfile ? evalProfile(i) : "applied";
        if (v === "excluded") return "excluded";
        var determinedByHolder = false;
        if (holderSets.length) {
          if (holderSets.some(function (set) { return Array.isArray(set) && set.indexOf(i) < 0; })) return "excluded";
          if (missingHolderSet) return "unknown";
          determinedByHolder = true;
        }
        if (i === sourceIndex) {
          if (info.includesSelf === false) return "excluded";
          if (info.includesSelf !== true && v === "applied" && !determinedByHolder) {


            return "unknown";
          }


        }
        return v;
      });
      if (info.activeOnly) {
        var am3 = opts.activeMember;
        if (am3 !== null && am3 !== undefined && filled.indexOf(am3) >= 0) {
          filled.forEach(function (i) { if (i !== am3 && verdicts[i] === "applied") verdicts[i] = "excluded"; });
        } else {

          filled.forEach(function (i) { if (verdicts[i] === "applied") verdicts[i] = "unknown"; });
          return finish(verdicts,
            "出場中のメンバー限定の効果だが、出場メンバーが未設定のため、適用先を確定できない",
            { sourceUnknownBlocks: info.includesSelf === true });
        }
      }
      var filterReason = null;
      if (missingHolderSet) {
        filterReason = "状態条件「" + conditions.join("・") + "」の所持者が未設定のため、適用先を確定できない";
      }
      return finish(verdicts, filterReason, { sourceUnknownBlocks: info.includesSelf === true });
    }

    return finish(verdictMap(function () { return "unknown"; }));
  }


  function statOrderRank(stat) {
    if (!isValid(stat)) return 140;
    var s = String(stat);
    var hasProf = s.indexOf("異常マスタリー") >= 0;
    var hasMast = s.indexOf("異常掌握") >= 0;
    if (hasProf && hasMast) return 75; // 両方を含む複合表記は 7 と 8 の間に置く
    if (s === "攻撃力" || s.indexOf("攻撃力") === 0) return 10;
    if (s.indexOf("会心率") >= 0) return 20;
    if (s.indexOf("会心ダメージ") >= 0) return 30;
    if (hasProf) return 70;
    if (hasMast) return 80;
    if (s.indexOf("属性ダメージ") >= 0) return 50;
    if (s.indexOf("ブレイク") >= 0) return 110;
    if (s.indexOf("通常攻撃") >= 0 || s.indexOf("終結スキル") >= 0 ||
        s.indexOf("強化特殊スキル") >= 0 || s.indexOf("連携スキル") >= 0 ||
        s.indexOf("ダッシュ攻撃") >= 0 || s.indexOf("追加攻撃") >= 0) return 60;
    if (s.indexOf("与ダメージ") >= 0) return 40;
    if ((s.indexOf("状態異常") >= 0 && s.indexOf("ダメージ") >= 0) ||
        s.indexOf("混沌ダメージ") >= 0 || s.indexOf("狂咲") >= 0 ||
        s.indexOf("暴傷") >= 0 || s.indexOf("耀変") >= 0 || s.indexOf("昇華") >= 0) return 90;
    if (s.indexOf("衝撃力") >= 0) return 100;
    if (s.indexOf("防御力無視") >= 0 || s.indexOf("防御無視") >= 0) return 120;
    if (s.indexOf("貫通") >= 0) return 130;
    return 140;
  }


  function enemyStatRank(stat) {
    if (!isValid(stat)) return 70;
    var s = String(stat);
    if (s.indexOf("防御") >= 0 && s.indexOf("低下") >= 0) return 10;
    if (s.indexOf("耐性") >= 0 && s.indexOf("低下") >= 0) return 20;
    if (s.indexOf("耐性") >= 0 && s.indexOf("無視") >= 0) return 30;
    if (s.indexOf("被ダメージ") >= 0) return 40;
    if (s.indexOf("状態異常") >= 0) return 50;
    if (s.indexOf("与ダメージ") >= 0) return 60;
    return 70;
  }


  var AUX_TIME_RE = /継続時間|持続時間|チャージ時間|クールタイム|展開時間|延長可能時間|発動可能回数|使用回数/;
  var AUX_RESOURCE_STATS = {};
  ["エネルギー", "エネルギー獲得効率", "エネルギー生成効率", "エネルギー消費",
   "エネルギー回復効率", "デシベル値", "デシベル", "デシベル値上限", "デシベル獲得量",
   "デシベル獲得効率", "デシベル値獲得効率", "アドレナリン", "アドレナリンコスト",
   "アドレナリン回復効率", "アドレナリン回復速度", "アイアンエナジー",
   "アイアンエナジー消費量", "意気", "威風", "威勢", "才覚", "毒素", "囚電",
   "残痕", "残痕蓄積効率", "燎火", "燎火返還", "着火点", "白雷", "雷鳴", "電力",
   "パルス", "パワー", "パワー（スタック）", "動力（スタック）", "洞察力", "覚悟",
   "高評価", "青溟剣勢", "氷蝕値", "氷刑", "落霜", "昇焔", "風食", "電壺", "電閃",
   "蛇の影", "糸の鋒鋩", "骨蝕みの印", "影の協奏", "熱き心", "炎舞覚醒",
   "ブラッドエンブレム", "チャージレベル", "銀星チャージ", "クイックチャージ",
   "支援ポイント", "絶意獲得量", "業火獲得効率", "燼痕蓄積量", "急凍パワー",
   "Frostbite Point", "虚光（特殊）", "残り火", "暴露", "森羅万象",
   "特殊状態（爆発状態）", "特殊状態（猟歩）", "火力鎮圧確定発動",
   "Aerial Patrol Spear／Converging Spear使用回数", "かっとばせバフ効果", "かっとばせ！"
  ].forEach(function (s) { AUX_RESOURCE_STATS[s] = true; });

  function isAuxiliaryEffect(e) {
    if (!isValid(e.target_stat)) return false;
    var stat = String(e.target_stat);
    if (AUX_TIME_RE.test(stat)) return true;
    if (AUX_RESOURCE_STATS[stat]) return true;

    if (/(獲得効率|生成効率|回復効率|回復速度|獲得量|蓄積量)$/.test(stat) &&
        stat.indexOf("状態異常") < 0 && stat.indexOf("ブレイク") < 0 &&
        stat.indexOf("HP") < 0) return true;
    return false;
  }


  function trimNum(x) { return (Math.round(x * 1000) / 1000).toString(); }
  function groupedNum(x) {
    var s = trimNum(x);
    var neg = s.charAt(0) === "-";
    if (neg) s = s.slice(1);
    var parts = s.split(".");
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return (neg ? "-" : "") + parts.join(".");
  }
  function formatBuffAmount(value, unit) {
    if (!isNum(value)) return null;
    var cu = canonicalUnit(unit);
    var sign = value > 0 ? "+" : value < 0 ? "-" : "";
    var abs = Math.abs(value);
    if (cu === "ratio") return sign + trimNum(abs * 100) + "%";
    var num = groupedNum(abs);
    if (!cu || cu === NA) return sign + num;
    if (cu === "Pt") return sign + num + " Pt";
    if (cu === "ratio_of_atk") return sign + num + "（攻撃力比）";
    return sign + num + cu;
  }


  function validateManualReferenceValue(value, unit, app) {
    var issues = [];
    if (!isNum(value)) {
      return { valid: false, issues: ["手動指定値が数値ではない"] };
    }
    var cu = isValid(unit) ? canonicalUnit(unit) : null;
    var maxValue = app ? app.maxValue : null;
    var maxUnit = app ? app.maxValueUnit : null;
    if (maxValue === null || maxValue === undefined) {
      issues.push("上限値が未取得のため、手動指定値を検証できない");
    } else if (!maxUnit) {
      issues.push("上限値の単位が不明のため、手動指定値を検証できない（単位不明の最大値は確定集計に使わない）");
    } else if (cu && cu !== maxUnit) {
      issues.push("単位が上限値の単位（" + maxUnit + "）と一致しない");
    } else if (!cu) {
      issues.push("単位が未指定のため、上限値の単位（" + maxUnit + "）と一致するか確認できない");
    } else if (maxValue >= 0) {
      if (value < 0) {
        issues.push("負の値は指定できない（この効果の許容範囲は 0 〜 上限値）");
      } else if (value > maxValue) {
        issues.push("上限値（" + formatValue(maxValue, maxUnit) + "）を超えている");
      }
    } else {

      if (value > 0) {
        issues.push("正の値は指定できない（この効果の許容範囲は上限値 〜 0）");
      } else if (value < maxValue) {
        issues.push("上限値（" + formatValue(maxValue, maxUnit) + "）を下回っている");
      }
    }
    return { valid: issues.length === 0, issues: issues };
  }


  function resolveReferenceApplication(e, ctx, instState) {
    ctx = ctx || {};
    var r = resolveExactValue(e, ctx);
    var mode = (instState && isValid(instState.refMode)) ? String(instState.refMode) : "max";
    if (isNum(e.whole_seconds_input_max)) mode = "calc";
    var coefficient = null, coefficientUnit = null, maxValue = null, maxValueUnit = null;
    if (r.status === "leveled_reference") {
      coefficient = r.coefficient; coefficientUnit = r.coefficientUnit;
      maxValue = r.maxValue; maxValueUnit = r.maxValueUnit;
    } else if (r.status === "reference") {
      coefficient = (r.coefficient !== undefined) ? r.coefficient : null;
      coefficientUnit = (r.coefficientUnit !== undefined) ? r.coefficientUnit : null;


      if (isNum(e.max_value) && e.max_value_kind !== "shield_cap") {
        maxValue = e.max_value;
        maxValueUnit = isValid(e.max_unit) ? canonicalUnit(e.max_unit) : null;
      }
    }
    var stateMultiplier = 1;
    var holders = isValid(e.reference_multiplier_state) ? ctx.stateHolders?.[e.reference_multiplier_state] : null;
    if (Array.isArray(holders) && holders.includes(ctx.sourceIndex) &&
        isNum(e.reference_state_multiplier) && e.reference_state_multiplier > 0) {
      stateMultiplier = e.reference_state_multiplier;
      if (isNum(maxValue)) maxValue *= stateMultiplier;
    }
    if (isNum(maxValue) && isNum(ctx.referenceCapMultiplier)) {
      maxValue *= ctx.referenceCapMultiplier;
    }
    if (isNum(maxValue) && isNum(ctx.referenceCapBonus)) {
      maxValue += ctx.referenceCapBonus;
    }
    var referenceStats = e.opening_stat_context === "activation" ? ctx.activationStats : ctx.openingStats;
    var opening = referenceStats && isValid(e.opening_stat_key) ? referenceStats[e.opening_stat_key] : null;
    var calculatedUnit = maxValueUnit || (isValid(e.unit) ? canonicalUnit(e.unit) : null);
    var openingBaseRow = isValid(e.opening_stat_key) && isValid(e.level_type)
      ? pickParameterValue(ctx.values || [], e.level_type, wantedLevelFor(e.level_type, ctx), "opening_base") : null;
    var openingBase = openingBaseRow ? openingBaseRow.value : e.opening_stat_base;
    var openingFactor = isNum(e.opening_stat_factor) ? e.opening_stat_factor : coefficient;

    var unresolvedCoefficient = e.effect_id === "AS-1" && isNum(ctx.referenceCapBonus);
    var hasOpeningRule = !unresolvedCoefficient && isValid(e.opening_stat_key) && isNum(e.opening_stat_threshold) &&
      isNum(openingFactor) && isNum(openingBase) && isValid(calculatedUnit);
    var out = {
      mode: mode,
      referenceStat: isValid(e.reference_stat) ? e.reference_stat : null,
      coefficient: coefficient, coefficientUnit: coefficientUnit,
      maxValue: maxValue, maxValueUnit: maxValueUnit,
      maxValueKind: isValid(e.max_value_kind) ? e.max_value_kind : null,
      qualityLevel: isValid(e.quality_level) ? e.quality_level : null,
      appliedValue: null, appliedUnit: null, valueKind: null,

      validation: null,
      calcAvailable: !!hasOpeningRule
    };
    if (mode === "manual") {
      if (instState && isNum(instState.refValue)) {
        out.appliedValue = instState.refValue;
        out.appliedUnit = isValid(instState.refUnit) ? canonicalUnit(instState.refUnit) : maxValueUnit;
        out.validation = validateManualReferenceValue(
          instState.refValue, instState.refUnit, out);
        out.valueKind = out.validation.valid ? "manual" : "manual_invalid";
      } else {
        out.valueKind = "manual_unset";
      }
    } else if (mode === "calc") {
      out.valueKind = hasOpeningRule ? "calc_input_missing" : "calc_unavailable";
      var validSeconds = !isNum(e.whole_seconds_input_max) ||
        (Number.isInteger(opening) && opening > 0 && opening <= e.whole_seconds_input_max);
      if (hasOpeningRule && isNum(opening) && opening >= 0 && validSeconds) {
        var excess = Math.max(0, opening - e.opening_stat_threshold);
        if (isNum(e.opening_stat_step) && e.opening_stat_step > 0) {

          excess = Math.floor(excess / e.opening_stat_step + 1e-12);
        }
        var value = (openingBase + excess * openingFactor) * stateMultiplier;
        if (isNum(ctx.referenceCapMultiplier)) value *= ctx.referenceCapMultiplier;
        if (isNum(e.opening_stat_cap)) value = Math.min(value, e.opening_stat_cap * stateMultiplier);
        if (isNum(maxValue)) value = Math.min(value, maxValue);
        if (Number.isFinite(value)) {
          out.appliedValue = value;
          out.appliedUnit = calculatedUnit;
          out.valueKind = "calculated";
        }
      }
    } else {
      mode = "max";
      out.mode = "max";
      if (maxValue !== null && maxValue !== undefined) {
        out.appliedValue = maxValue;
        out.appliedUnit = maxValueUnit;
        out.valueKind = "max_assumed";
      } else {
        out.valueKind = "max_unknown";
      }
    }
    return out;
  }


  function summarizeReferenceApplication(app) {
    if (!app) return null;
    return {
      mode: app.mode, valueKind: app.valueKind,
      appliedValue: app.appliedValue, appliedUnit: app.appliedUnit,
      coefficient: app.coefficient, coefficientUnit: app.coefficientUnit,
      maxValue: app.maxValue, maxValueUnit: app.maxValueUnit,
      maxValueKind: app.maxValueKind || null,
      referenceStat: app.referenceStat,
      validation: app.validation || null
    };
  }


  function resolveBuffDisplay(e, ctx, instState) {
    ctx = ctx || {};
    var r = resolveExactValue(e, ctx);
    if (r.status === "fixed" || r.status === "leveled") {
      var vtUnknown = isValid(e.value_type) && e.value_type === "unknown";
      return { kind: "value", value: r.value, unit: r.unit,
               confirmed: !vtUnknown, valueKind: null,
               tag: vtUnknown ? "参考値" : null, resolution: r };
    }
    if (r.status === "reference" || r.status === "leveled_reference") {
      var app = resolveReferenceApplication(e, ctx, instState);
      if (app.appliedValue !== null && app.appliedValue !== undefined) {
        return { kind: "reference", value: app.appliedValue, unit: app.appliedUnit,
                 confirmed: false, valueKind: app.valueKind,
                 tag: app.valueKind === "max_assumed" ? "最大値"
                   : app.valueKind === "manual" ? "手動指定"
                   : app.valueKind === "manual_invalid" ? "手動指定（要確認）"
                   : app.valueKind === "calculated" ? "指定した参照値から算出" : null,
                 application: app, resolution: r };
      }
      var reason = app.valueKind === "max_unknown" ? "最大値が未取得のため効果量を表示できない"
        : app.valueKind === "manual_unset" ? "手動指定値が未入力"
        : app.valueKind === "calc_input_missing" ? "参照ステータスの実値が未入力"
        : "ステータス参照計算は変換規則が未確認のため利用できない";
      return { kind: "missing", reason: reason, application: app, resolution: r };
    }
    if (r.status === "missing_level") {

      if (r.levelType === "party_count") {
        return { kind: "missing",
                 reason: (r.level === null || r.level === undefined)
                   ? "編成人数依存の効果量が未確定（編成の文脈がない）"
                   : "編成人数（" + r.level + "名）に対応する段階値が未登録",
                 resolution: r };
      }
      return { kind: "missing",
               reason: "指定レベル（" + (r.level === null || r.level === undefined ? "文脈なし" : r.level) + "）の値が未取得",
               resolution: r };
    }
    return { kind: "missing", reason: r.reason || "効果量が未取得", resolution: r };
  }


  function buildBuffView(db, party, savedStates, extras, precomputedInstances) {
    extras = extras || {};
    party = party || [];
    var instances = precomputedInstances || resolveInstances(db, party, savedStates, extras);
    var values = (db && db.effect_values) || {};
    var members = party.map(function (m, mi) {
      return { memberIndex: mi, agent: (m && m.agent) || "", applied: [], pending: [] };
    });
    var enemy = { applied: [], pending: [] };
    var entities = [];
    var unknown = [], auxiliary = [];

    function sortRows(list) {
      list.sort(function (a, b) {
        if (a.rank !== b.rank) return a.rank - b.rank;
        if (a.statLabel !== b.statLabel) return a.statLabel < b.statLabel ? -1 : 1;
        var an = a.effect ? (a.effect.effect_name || "") : (a.manual ? a.manual.name || "" : "");
        var bn = b.effect ? (b.effect.effect_name || "") : (b.manual ? b.manual.name || "" : "");
        return an < bn ? -1 : an > bn ? 1 : 0;
      });
    }

    instances.forEach(function (it) {
      if (it.resolution.kind === "mindscape_modifier") return;
      var e = it.effect;
      if (extras.omitEffect?.(e) || (extras.omitSilverStar && isSilverStarEffect(e.effect_id))) return;
      var m = party[it.memberIndex] || {};
      var ctx = { refinement: m.refinement, skillLevel: memberSkillLevel(m), coreSkill: m.coreSkill,
                  potentialStage: m.potentialStage, agentLevel: m.agentLevel,
                  openingStats: extras.openingStats && extras.openingStats[it.memberIndex],
                  sourceIndex: it.memberIndex, stateHolders: extras.combatConditions?.stateHolders,
                  activationStats: extras.activationStats && extras.activationStats[it.memberIndex],
                  partyCount: partyCountFor(db, party, e, it.memberIndex),
                  referenceCapMultiplier: it.resolution.referenceCapMultiplier,
                  referenceCapBonus: it.resolution.referenceCapBonus,
                  mindscapeValue: it.resolution.mindscapeValue,
                  stacks: it.state.stacks,
                  values: values[e.effect_id] || [] };

      var tinfo = resolveTarget(e);
      var scope = effectTargetScope(e);
      var row = {
        instanceId: it.instanceId, effect: e, sourceModifier: it.resolution.sourceModifier, manual: null,
        memberIndex: it.memberIndex, via: it.via, state: it.state,
        resolution: it.resolution, scope: scope, targetInfo: tinfo,
        ability: it.ability || null,

        potential: it.potential || null, recipientResolution: null,




        auxiliary: isAuxiliaryEffect(e) ||
          isTotalExcludedCategory(isValid(e.calculation_category) ? e.calculation_category : null),
        display: resolveBuffDisplay(e, ctx, it.state),
        statLabel: isValid(e.target_stat) ? String(e.target_stat)
          : (isValid(e.effect_name) ? String(e.effect_name) : e.effect_id),
        rank: 0
      };
      row.rank = tinfo.type === "enemy" ? enemyStatRank(e.target_stat) : statOrderRank(e.target_stat);
      if (row.auxiliary) { auxiliary.push(row); return; }
      var applied = it.state.activation === "on" && it.resolution.status === "resolved" &&
                    row.display.kind !== "missing";
      if (["RN-5", "RN-6"].includes(e.effect_id) && e.aggregation_rule === "unknown") {
        applied = false;
        if (row.display.kind !== "missing") row.display.tag = "参考値";
      }
      if (tinfo.type === "enemy") { (applied ? enemy.applied : enemy.pending).push(row); return; }


      if (tinfo.type === "entity") { entities.push(row); return; }
      if (tinfo.type === "self_and_entity") {
        entities.push(row);
        var selfEntSec = members[it.memberIndex];
        if (selfEntSec) (applied ? selfEntSec.applied : selfEntSec.pending).push(row);
        return;
      }
      if (tinfo.type === "all_members_and_entity") {
        entities.push(row);
        members.forEach(function (sec) {
          if (sec.agent) (applied ? sec.applied : sec.pending).push(row);
        });
        return;
      }
      if (tinfo.type === "self") {
        var selfSec = members[it.memberIndex];
        if (selfSec) (applied ? selfSec.applied : selfSec.pending).push(row);
        return;
      }
      if (["all_members", "other_members", "filtered_members", "selected_member",
           "active_member", "self_and_active_member", "self_and_selected_member"].indexOf(tinfo.type) >= 0) {




        var rec = resolveRecipients(db, party, it.memberIndex, tinfo,
                                    recipientOptsFor(extras, it.instanceId));
        row.recipientResolution = rec;
        var hasApplied = members.some(function (sec, ix) { return rec.verdicts[ix] === "applied"; });
        if (!hasApplied) { unknown.push(row); return; }
        members.forEach(function (sec, ix) {
          var v = rec.verdicts[ix];
          if (v === "applied") (applied ? sec.applied : sec.pending).push(row);
          else if (v === "unknown" && sec.agent) sec.pending.push(row);
        });
        return;
      }

      unknown.push(row);
    });



    (extras.manualEffects || []).forEach(function (mn) {
      var mType = isValid(mn.targetType) ? mn.targetType : "unknown";
      var numVal = (mn.value === "" || mn.value === null || mn.value === undefined)
        ? null : Number(mn.value);
      if (numVal !== null && isNaN(numVal)) numVal = null;


      var mnCat = isValid(mn.calculationCategory) ? mn.calculationCategory : null;
      if (!mnCat) {
        var cvMn = toCanonicalValue(numVal, mn.unit || null);
        var dMn = deriveCalculationCategory(mn.targetStat || null, cvMn.unit || null,
                                            isValid(mn.damageScope) ? mn.damageScope : null);
        mnCat = dMn ? dMn.category : null;
      }
      var mnAux = isTotalExcludedCategory(mnCat);
      var row = {
        instanceId: "manual:" + mn.id, effect: null, manual: mn,
        memberIndex: null, via: "manual", state: { activation: "on" },
        resolution: { status: "resolved" }, scope: mType === "enemy" ? "enemy" : "unknown",
        targetInfo: { type: mType }, ability: null, auxiliary: mnAux,
        display: numVal !== null
          ? { kind: "value", value: numVal, unit: mn.unit || null, confirmed: false,
              valueKind: "manual", tag: "手動追加" }
          : { kind: "missing", reason: "数値が未入力" },
        statLabel: mn.targetStat || mn.name || "（名称未入力）",
        rank: mType === "enemy" ? enemyStatRank(mn.targetStat) : statOrderRank(mn.targetStat)
      };
      if (mnAux) { auxiliary.push(row); return; }
      if (mType === "enemy") { enemy.applied.push(row); return; }
      if (mType === "self" || mType === "all_members" || mType === "other_members") {

        members.forEach(function (sec) { if (sec.agent) sec.applied.push(row); });
        return;
      }
      unknown.push(row);
    });

    members.forEach(function (sec) { sortRows(sec.applied); sortRows(sec.pending); });
    sortRows(enemy.applied); sortRows(enemy.pending);
    sortRows(entities);
    sortRows(unknown); sortRows(auxiliary);
    var counts = {
      applied: members.reduce(function (s, sec) { return s + sec.applied.length; }, 0) + enemy.applied.length,
      pending: members.reduce(function (s, sec) { return s + sec.pending.length; }, 0) + enemy.pending.length,
      unknown: unknown.length,
      auxiliary: auxiliary.length,
      entities: entities.length
    };
    return { members: members, enemy: enemy, entities: entities, unknown: unknown,
             auxiliary: auxiliary, counts: counts };
  }


  function buildCopyText(view, party, opts) {
    opts = opts || {};
    var lines = [];
    function amountOf(row) {
      var d = row.display;
      if (d.kind === "missing") return "（" + d.reason + "）";
      var amt = formatBuffAmount(d.value, d.unit);
      var suffix = "";
      if (d.valueKind === "max_assumed") suffix = d.tag === "参考値"
        ? "（参考上限・最大値仮定・合成未確定）" : "（最大値仮定）";
      else if (d.valueKind === "manual") suffix = "（手動指定）";
      else if (d.tag === "参考値") suffix = "（参考値・未確定）";
      else if (d.tag === "手動追加") suffix = "（手動追加）";
      return (amt === null ? "（数値なし）" : amt) + suffix;
    }
    function rowLine(row) {
      var s = "- " + row.statLabel + " " + amountOf(row);
      if (opts.detail) {
        var e = row.effect;
        var parts = [];
        if (opts.ownerLabel) parts.push("発生元: " + opts.ownerLabel(row));
        if (e) {
          if (isValid(e.trigger)) parts.push("発動条件: " + e.trigger);
          if (isValid(e.source_url)) parts.push("出典: " + e.source_url);
          if (isValid(e.checked_date)) parts.push("確認日: " + e.checked_date);
          if (isValid(e.quality_level)) parts.push("品質: " + e.quality_level);
          if (isValid(e.verification_status)) parts.push("検証状態: " + e.verification_status);
          if (isValid(e.notes)) parts.push("未確定事項等: " + e.notes);
          if (row.display.kind === "missing") parts.push("状態: " + row.display.reason);
        }
        if (parts.length) s += "\n  " + parts.join("\n  ");
      }
      return s;
    }
    lines.push("【編成】");
    (party || []).forEach(function (m, i) {
      if (!m || !m.agent) return;
      var label = "- " + m.agent + " M" + (m.mindscape || 0);
      if (opts.equipmentLabel) {
        var eq = opts.equipmentLabel(m);
        if (eq) label += " / " + eq;
      }
      lines.push(label);
    });
    view.members.forEach(function (sec) {
      if (!sec.agent) return;
      lines.push("");
      lines.push("【" + sec.agent + "に適用されるバフ】");
      if (sec.applied.length) sec.applied.forEach(function (r) { lines.push(rowLine(r)); });
      else lines.push("- （表示できるバフなし）");
      if (opts.detail && sec.pending.length) {
        lines.push("（未発動・未確定の効果 " + sec.pending.length + " 件）");
        sec.pending.forEach(function (r) { lines.push(rowLine(r)); });
      }
    });
    lines.push("");
    lines.push("【敵へのデバフ】");
    if (view.enemy.applied.length) view.enemy.applied.forEach(function (r) { lines.push(rowLine(r)); });
    else lines.push("- （表示できるデバフなし）");
    if (opts.detail && view.enemy.pending.length) {
      lines.push("（未発動・未確定の効果 " + view.enemy.pending.length + " 件）");
      view.enemy.pending.forEach(function (r) { lines.push(rowLine(r)); });
    }
    if (view.entities && view.entities.length) {
      var entRows = view.entities.filter(function (r) {
        return opts.detail || (r.state && r.state.activation === "on");
      });
      if (entRows.length) {
        lines.push("");
        lines.push("【召喚物・特殊エンティティへの効果】");
        entRows.forEach(function (r) { lines.push(rowLine(r)); });
      }
    }
    if (view.unknown.length) {
      lines.push("");
      lines.push("【適用対象が未確定の効果】 " + view.unknown.length + " 件");
      if (opts.detail) view.unknown.forEach(function (r) { lines.push(rowLine(r)); });
    }
    return lines.join("\n");
  }


  var AGGREGATION_RULES = ["additive", "max_only", "min_only", "latest_only",
                           "first_only", "separate", "unknown"];

  var ORDER_DEPENDENT_RULES = { latest_only: true, first_only: true };

  var AGGREGATION_CATEGORY_LABELS = {
    atk_pct: "攻撃力（割合）", atk_flat: "攻撃力（固定値）",
    hp_pct: "HP（割合）", hp_flat: "HP（固定値）",
    def_pct: "防御力（割合）", def_flat: "防御力（固定値）",
    crit_rate: "会心率", crit_dmg: "会心ダメージ",
    crit_dmg_scoped: "会心ダメージ（適用範囲別）",
    anomaly_crit_dmg: "状態異常会心ダメージ",
    rupture_crit_dmg: "暴傷ダメージ",
    dmg_general: "与ダメージ（一般）", dmg_scoped: "与ダメージ（適用範囲別）",
    anomaly_dmg: "異常ダメージ", taken_general: "被ダメージ（一般）",
    taken_scoped: "被ダメージ（適用範囲別）", taken_anomaly: "被異常ダメージ",
    anomaly_prof: "異常マスタリー", mastery_pct: "異常掌握（割合）",
    mastery_flat: "異常掌握（固定値）", impact_pct: "衝撃力（割合）",
    impact_flat: "衝撃力（固定値）", break_value: "ブレイク値",
    def_down: "防御力低下", def_ignore: "防御力無視",
    pen_rate: "貫通率", pen_flat: "貫通値", anomaly_buildup: "異常蓄積効率",
    energy_regen_rate: "エネルギー自動回復（固定値）",
    energy_regen_pct: "エネルギー自動回復（割合）"
  };
  var AGGREGATION_CATEGORY_PREFIX_LABELS = {
    dmg_element: "属性与ダメージ", res_down: "属性耐性低下",
    res_ignore: "属性耐性無視", anomaly_buildup: "異常蓄積効率",
    anomaly_dmg: "異常ダメージ", shield: "シールド", mult: "倍率",
    duration: "持続時間", count: "回数・個数", resource: "リソース",
    heal: "回復", stat: "", other: "その他"
  };
  function aggregationCategoryLabel(cat) {
    if (!cat) return "（計算区分未登録）";
    if (AGGREGATION_CATEGORY_LABELS[cat]) return AGGREGATION_CATEGORY_LABELS[cat];
    var i = cat.indexOf(":");
    if (i > 0) {
      var head = cat.slice(0, i), rest = cat.slice(i + 1);
      if (head === "stat") return rest;
      if (AGGREGATION_CATEGORY_PREFIX_LABELS[head]) {
        return AGGREGATION_CATEGORY_PREFIX_LABELS[head] + "（" + rest + "）";
      }
    }
    return cat;
  }

  function defaultRuleForCategory(cat) {
    if (!cat) return null;
    var head = cat.split(":")[0];
    if (head === "other") return "unknown";
    if (["shield", "mult", "duration", "count", "resource", "heal"].indexOf(head) >= 0) {
      return "separate";
    }
    return "additive";
  }

  var CATEGORY_EXPECTED_UNITS = {
    atk_pct: ["ratio"], atk_flat: ["Pt"], hp_pct: ["ratio"], hp_flat: ["Pt"],
    def_pct: ["ratio"], def_flat: ["Pt"], crit_rate: ["ratio"],
    crit_dmg: ["ratio"], crit_dmg_scoped: ["ratio"], anomaly_crit_dmg: ["ratio"],
    dmg_general: ["ratio"], dmg_scoped: ["ratio"],
    taken_general: ["ratio"], taken_scoped: ["ratio"], taken_anomaly: ["ratio"],
    def_down: ["ratio"], def_ignore: ["ratio"],
    pen_rate: ["ratio"], pen_flat: ["Pt"],
    anomaly_prof: ["Pt"], mastery_pct: ["ratio"], mastery_flat: ["Pt"],
    impact_pct: ["ratio"], impact_flat: ["Pt"], break_value: ["ratio"],
    anomaly_buildup: ["ratio"], anomaly_dmg: ["ratio"],
    rupture_crit_dmg: ["ratio"],
    energy_regen_rate: ["Pt/秒"], energy_regen_pct: ["ratio"]
  };
  var CATEGORY_UNIT_PREFIXES = {
    "dmg_element:": ["ratio"], "res_down:": ["ratio"],
    "res_ignore:": ["ratio"], "anomaly_buildup:": ["ratio"],
    "anomaly_dmg:": ["ratio"]
  };
  function expectedUnitsForCategory(cat) {
    if (!cat) return null;
    if (CATEGORY_EXPECTED_UNITS[cat]) return CATEGORY_EXPECTED_UNITS[cat];
    var heads = Object.keys(CATEGORY_UNIT_PREFIXES);
    for (var i = 0; i < heads.length; i++) {
      if (cat.indexOf(heads[i]) === 0) return CATEGORY_UNIT_PREFIXES[heads[i]];
    }
    return null;
  }
  function validateCategoryUnit(cat, unit) {
    var exp = expectedUnitsForCategory(cat);
    if (!exp || !unit) return null;
    if (exp.indexOf(unit) >= 0) return null;
    return { category: cat, unit: unit, expected: exp.slice() };
  }


  function deriveCalculationCategory(stat, unit, scope) {
    var s = isValid(stat) ? String(stat).trim() : "";
    var u = isValid(unit) ? canonicalUnit(String(unit).trim()) : "";
    if (!s || !u) return null;
    function d(category, rule) { return { category: category, rule: rule || "additive" }; }
    if (s === "攻撃力") { if (u === "ratio") return d("atk_pct"); if (u === "Pt") return d("atk_flat"); }
    if (s === "最大HP" || s === "HP" || s === "HP上限") {
      if (u === "ratio") return d("hp_pct"); if (u === "Pt") return d("hp_flat");
    }
    if (s === "防御力") { if (u === "ratio") return d("def_pct"); if (u === "Pt") return d("def_flat"); }
    if (s === "会心率" && u === "ratio") return d("crit_rate");
    if (s === "会心ダメージ" && u === "ratio") return d(scope ? "crit_dmg_scoped" : "crit_dmg");
    var mAn = s.match(/^(.+?)属性異常ダメージ$/);
    if (mAn && u === "ratio") return d("anomaly_dmg:" + mAn[1]);
    var mEl = s.match(/^(.+?)属性ダメージ$/);
    if (mEl && u === "ratio") return d("dmg_element:" + mEl[1]);
    var mEl2 = s.match(/^(.+?)属性与ダメージ$/);
    if (mEl2 && u === "ratio") return d("dmg_element:" + mEl2[1]);
    if (s === "与ダメージ" && u === "ratio") return d(scope ? "dmg_scoped" : "dmg_general");
    if ((s === "異常ダメージ" || s === "状態異常ダメージ") && u === "ratio") return d("anomaly_dmg");
    if (s === "被ダメージ" && u === "ratio") return d(scope ? "taken_scoped" : "taken_general");
    if ((s === "被異常ダメージ" || s === "被状態異常ダメージ") && u === "ratio") return d("taken_anomaly");
    if (s === "異常マスタリー" && u === "Pt") return d("anomaly_prof");
    if (s === "異常掌握") { if (u === "ratio") return d("mastery_pct"); if (u === "Pt") return d("mastery_flat"); }
    if (s === "衝撃力") { if (u === "ratio") return d("impact_pct"); if (u === "Pt") return d("impact_flat"); }

    if (s === "エネルギー自動回復") {
      if (u === "Pt/秒") return d("energy_regen_rate");
      if (u === "ratio") return d("energy_regen_pct");
    }
    if (s === "ブレイク値" && u === "ratio") return d("break_value");
    if (s === "暴傷ダメージ" && u === "ratio") return d("rupture_crit_dmg");
    if (s === "防御力低下" && u === "ratio") return d("def_down");
    if (s === "防御力無視" && u === "ratio") return d("def_ignore");
    if (s === "貫通率" && u === "ratio") return d("pen_rate");
    if (s === "貫通値" && u === "Pt") return d("pen_flat");
    var mRd = s.match(/^(.+?)属性耐性低下$/);
    if (mRd && u === "ratio") return d("res_down:" + mRd[1]);
    var mRi = s.match(/^(.+?)属性耐性無視$/);
    if (mRi && u === "ratio") return d("res_ignore:" + mRi[1]);
    if ((s === "状態異常蓄積効率" || s === "異常蓄積効率") && u === "ratio") return d("anomaly_buildup");
    var mBu = s.match(/^(.+?)属性(?:状態異常|異常)蓄積効率$/);
    if (mBu && u === "ratio") return d("anomaly_buildup:" + mBu[1]);
    if (u === "ratio") return d("stat:" + s);
    if (u === "Pt") return d("resource:" + s, "separate");
    return null;
  }






  var GENERAL_SCOPES = { "全般": true, "全ダメージ": true, "スキル全般": true, "全攻撃": true };
  var SCOPE_KEY_GENERAL = "__general__";
  var SCOPE_KEY_UNKNOWN = "__unknown__";
  function aggregationScopeKey(entry) {

    if (isNA(entry.damage_scope)) return SCOPE_KEY_GENERAL;
    var sc = isValid(entry.damage_scope) ? entry.damage_scope : null;
    if (!sc) return SCOPE_KEY_UNKNOWN;
    if (GENERAL_SCOPES[sc]) return SCOPE_KEY_GENERAL;
    return sc;
  }
  function aggregationScopeLabel(scopeKey) {
    if (!scopeKey || scopeKey === SCOPE_KEY_GENERAL) return null;
    if (scopeKey === SCOPE_KEY_UNKNOWN) return "（適用範囲不明）";
    return scopeKey;
  }




  var TOTAL_EXCLUDED_PREFIXES = ["duration:", "count:", "resource:", "base_stat:"];
  function isTotalExcludedCategory(cat) {
    if (!cat) return false;
    for (var i = 0; i < TOTAL_EXCLUDED_PREFIXES.length; i++) {
      if (cat.indexOf(TOTAL_EXCLUDED_PREFIXES[i]) === 0) return true;
    }
    return false;
  }


  function pendingStackEntry(entry) {
    return entry.stackGroupId && entry.valueStatus &&
           entry.valueStatus !== "not_evaluated" && !isNum(entry.value);
  }

  function aggregateStats(agg, state) {
    void state; // 現行の集計は保存状態に依存しない（引数は互換のため維持）
    if (!agg) return null;
    var members = {}, enemyStore = { map: {}, order: [] };
    var heldBack = [];   // 合算保留（適用先つき）
    var unassigned = []; // 適用先が確定していない確定エントリ
    function storeFor(recipient) {
      if (recipient === "enemy") return enemyStore;
      if (!members[recipient]) members[recipient] = { map: {}, order: [] };
      return members[recipient];
    }
    function groupFor(recipient, entry, scopeKey) {
      var store = storeFor(recipient);
      var key = (entry.calculationCategory || "") + "|" + (entry.unit || "") +
                "|" + (scopeKey || "");
      if (!store.map[key]) {
        store.map[key] = {
          category: entry.calculationCategory || null,
          label: aggregationCategoryLabel(entry.calculationCategory),
          unit: entry.unit || null, scope: aggregationScopeLabel(scopeKey),
          total: null, items: [],
          flags: { assumedActivation: false, maxAssumed: false,
                   manualValue: false, qualityLevels: [] }
        };
        store.order.push(store.map[key]);
      }
      return store.map[key];
    }
    function noteFlags(group, entry) {
      var f = group.flags;
      if (entry.activationOrigin === "assumed") f.assumedActivation = true;
      if (entry.valueBasis === "reference_max_assumed") f.maxAssumed = true;
      if (entry.valueBasis === "reference_manual" || entry.valueBasis === "manual" ||
          entry.via === "manual") f.manualValue = true;
      if (entry.qualityLevel &&
          f.qualityLevels.indexOf(entry.qualityLevel) < 0) {
        f.qualityLevels.push(entry.qualityLevel);
      }
    }
    function itemOf(entry) {
      return {
        instanceId: entry.instanceId, effect_id: entry.effect_id || null,
        effect_name: entry.effect_name || null, owner: entry.owner || null,
        via: entry.via || null, value: entry.value, unit: entry.unit || null,
        counted: false, separate: false, heldReason: null, note: null,
        rule: null, qualityLevel: entry.qualityLevel || null,
        valueBasis: entry.valueBasis || null,
        activationOrigin: entry.activationOrigin || null,
        stackGroupId: entry.stackGroupId || null,

        category: entry.calculationCategory || null,
        stackResolutionRule: entry.stackResolutionRule || null,
        hadConflict: false
      };
    }

    var expanded = [];
    (agg.confirmed || []).concat((agg.uncertain || []).filter(pendingStackEntry))
      .forEach(function (entry) {
      if (!isNum(entry.value) && !entry.stackGroupId) return;
      if (entry.targetType === "enemy") {
        expanded.push({ entry: entry, recipient: "enemy" });
        return;
      }
      var applied = entry.appliedRecipients || [];
      if (!applied.length && isNum(entry.value)) unassigned.push(entry);
      applied.forEach(function (mi) {
        expanded.push({ entry: entry, recipient: mi });
      });
    });







    var stackPools = {}; // recipient|groupId -> {records: [{entry, recipient, item, conflict, pushed}]}
    expanded.forEach(function (x) {
      var entry = x.entry, recipient = x.recipient;
      var conflict = null;
      if (entry.stackConflict) {
        if (recipient === "enemy") {
          conflict = entry.stackConflict.enemyTarget ? entry.stackConflict : null;
        } else if ((entry.stackConflict.conflictingRecipients || [])
                     .indexOf(recipient) >= 0) {
          conflict = entry.stackConflict;
        }
      }


      if (isTotalExcludedCategory(entry.calculationCategory)) return;
      var rec = null;
      if (entry.stackGroupId) {
        var pk0 = recipient + "|" + entry.stackGroupId;
        if (!stackPools[pk0]) stackPools[pk0] = { records: [] };
        rec = { entry: entry, recipient: recipient, item: null,
                conflict: conflict, pushed: false };
        stackPools[pk0].records.push(rec);
      }
      if (!isNum(entry.value)) return;
      if (!entry.calculationCategory) {
        heldBack.push({ entry: entry, recipient: recipient,
          reason: "calculation_category_unregistered",
          note: "計算区分が未登録のため合算しない" });
        if (rec) rec.pushed = true;
        return;
      }
      var rule = entry.aggregationRule || "unknown";
      var group = groupFor(recipient, entry, aggregationScopeKey(entry));
      var item = itemOf(entry);
      item.rule = rule;
      if (rule === "additive" || rule === "max_only" || rule === "min_only") {
        item.counted = true;
      } else if (rule === "separate") {
        item.separate = true;
      } else if (ORDER_DEPENDENT_RULES[rule]) {
        item.heldReason = "order_dependent_rule";
        item.note = "順序依存の解決規則（" + rule + "）は自動解決せず個別表示とする";
      } else {
        item.heldReason = "aggregation_rule_unknown";
        item.note = "集計規則が未確認（unknown）のため合算しない";
      }
      item.hadConflict = !!conflict;
      group.items.push(item);
      noteFlags(group, entry);
      if (rec) rec.item = item;
    });







    function rawStackRule(entry) {
      if (Object.prototype.hasOwnProperty.call(entry, "stackResolution")) {
        return entry.stackResolution || null;
      }
      if (entry.stackResolutionRule) return entry.stackResolutionRule;
      if (entry.stackConflict && entry.stackConflict.resolutionRule) {
        return entry.stackConflict.resolutionRule;
      }
      return null;
    }
    Object.keys(stackPools).forEach(function (pk) {
      var records = stackPools[pk].records;

      var missingValue = records.length > 1 && records.some(function (r) {
        return !isNum(r.entry.value);
      });
      var competing = missingValue ? records : records.filter(function (r) { return !!r.conflict; });
      if (!competing.length) return;
      function holdAll(reason, note) {
        competing.forEach(function (r) {
          if (r.item) {
            r.item.counted = false;
            r.item.separate = false;
            r.item.heldReason = reason;
            r.item.note = note;
          }
          if (!r.pushed) {
            heldBack.push({ entry: r.entry, recipient: r.recipient,
              reason: reason, note: note });
            r.pushed = true;
          }
        });
      }
      if (missingValue) {
        holdAll("stack_value_unavailable",
          "重複制限の競合に効果量が未確定の効果が含まれるため、競合する全効果を合算しない");
        return;
      }


      var undetermined = competing.filter(function (r) {
        return r.item && (r.item.heldReason === "aggregation_rule_unknown" ||
                          r.item.heldReason === "order_dependent_rule");
      });
      if (undetermined.length) {
        holdAll(undetermined[0].item.heldReason,
          "重複制限の競合に集計規則が未確定の効果が含まれるため、競合する全効果を合算しない");
        return;
      }
      var rawRules = competing.map(function (r) { return rawStackRule(r.entry); });
      var distinct = [];
      rawRules.forEach(function (rr) {
        if (rr && distinct.indexOf(rr) < 0) distinct.push(rr);
      });
      var hasBlank = rawRules.some(function (rr) { return !rr; });
      if (distinct.length > 1) {
        holdAll("stack_rule_mixed",
          "同一の重複制限グループ内で解決規則が混在する（" + distinct.join(" / ") +
          "）ため合算しない");
        return;
      }
      if (hasBlank || distinct.length === 0) {
        var c0 = competing[0].conflict;
        holdAll("stack_conflict_unresolved",
          (c0 && c0.note) || "重複制限の解決規則が未確認のため合算しない");
        return;
      }
      var rule = distinct[0];
      if (rule !== "max_only" && rule !== "min_only") {
        holdAll("stack_conflict_unresolved",
          "重複制限の解決規則（" + rule + "）は順序依存のため自動解決しない");
        return;
      }

      var base = competing[0].item;
      var comparable = !!base && competing.every(function (r) {
        return !!r.item && r.item.category === base.category &&
          (r.item.unit || null) === (base.unit || null);
      });
      if (!comparable) {
        holdAll("stack_unit_mismatch",
          "同一の重複制限グループ内で計算区分・単位が一致しない、または比較できないため合算しない");
        return;
      }

      var scope0 = aggregationScopeKey(competing[0].entry);
      var sameScope = competing.every(function (r) {
        return aggregationScopeKey(r.entry) === scope0;
      });
      if (!sameScope) {
        holdAll("stack_scope_mismatch",
          "同一の重複制限グループ内で適用範囲が異なるため、最大値・最小値を比較せず合算しない");
        return;
      }
      var winner = competing[0];
      competing.forEach(function (r) {
        if (rule === "max_only" ? r.item.value > winner.item.value
                                : r.item.value < winner.item.value) winner = r;
      });
      competing.forEach(function (r) {
        if (r === winner) {
          r.item.note = "重複制限の解決規則（" + rule + "）により採用";
        } else {
          r.item.counted = false;
          r.item.heldReason = "stack_resolution_not_selected";
          r.item.note = "重複制限の解決規則（" + rule + "）により不採用";
        }
      });
    });




    function finalize(store) {
      store.order.forEach(function (g) {
        var sum = 0, has = false;
        var pools = {}; // poolKey -> adopted item
        g.items.forEach(function (it) {
          if (!it.counted) return;
          if (it.rule === "max_only" || it.rule === "min_only") {
            var pk = it.stackGroupId ? "g:" + it.stackGroupId
                                     : "i:" + it.instanceId;
            var winner = pools[pk];
            if (!winner) pools[pk] = it;
            else {
              var better = winner.rule === "max_only" ? it.value > winner.value : it.value < winner.value;
              var rejected = better ? winner : it;
              rejected.counted = false;
              rejected.heldReason = "stack_resolution_not_selected";
              rejected.note = "最大値・最小値の選択により不採用";
              if (better) pools[pk] = it;
            }
          } else {
            sum += it.value; has = true;
          }
        });
        Object.keys(pools).forEach(function (pk) {
          sum += pools[pk].value; has = true;
        });
        g.total = has ? sum : null;
      });
      return store.order;
    }
    var memberOut = {};
    Object.keys(members).forEach(function (mi) {
      memberOut[mi] = { groups: finalize(members[mi]), uncertainCount: 0 };
    });

    (agg.uncertain || []).forEach(function (entry) {
      (entry.unresolvedRecipients || []).forEach(function (mi) {
        if (!memberOut[mi]) memberOut[mi] = { groups: [], uncertainCount: 0 };
        memberOut[mi].uncertainCount++;
      });
    });
    return {
      members: memberOut,
      enemy: { groups: finalize(enemyStore) },
      heldBack: heldBack,
      unassigned: unassigned,
      uncertainCount: (agg.uncertain || []).length,
      notApplicableCount: (agg.notApplicable || []).length
    };
  }


  var ATTACK_TYPES = ["通常攻撃", "ダッシュ攻撃", "回避反撃", "クイック支援", "支援突撃",
    "特殊スキル", "強化特殊スキル", "連携スキル", "終結スキル"];
  var NAMED_ATTACK = new RegExp("^(" + ATTACK_TYPES.join("|") + ")[:：]([^:：／]+)$");
  var ATTACK_ELEMENT = /^(物理|炎|氷|電気|エーテル|風)属性(?:ダメージ|攻撃)?(?:全般)?$/;

  function isGeneralBuffScope(scope) {
    return scope === null || /^全属性(?:ダメージ|攻撃)?(?:全般)?$/.test(scope) ||
      ATTACK_ELEMENT.test(scope);
  }

  function attackScopeMatch(scope, attack) {
    if (scope === "追加攻撃") return attack.type === "追加攻撃";
    if (scope === "氷属性以外の属性ダメージ") return attack.element ? attack.element !== "氷" : null;
    if (scope === null || /^全属性(?:ダメージ|攻撃)?(?:全般)?$/.test(scope)) return true;
    if (/^(?:狂咲|乱流|混沌|耀変|透徹|鋭撃|暴傷)(?:ダメージ)?(?:（|$)/.test(scope)) return false;
    var classes = scope.split(/[、・／]/);
    if (classes.every(function (part) { return ATTACK_TYPES.includes(part); })) {
      return classes.includes(attack.type);
    }
    var parts = scope.split("／");
    var verdicts = parts.map(function (part) {
      if (ATTACK_TYPES.includes(part)) return part === attack.type;
      if (part === "通常の骨蝕み") return attack.name === "骨蝕み" && attack.variant === "regular";
      if (part === "骨蝕み") return attack.name === "骨蝕み";
      if (attack.name && part === attack.name) return true;
      var named = NAMED_ATTACK.exec(part);
      if (named && !/[・、]?(?:限定|発動中|のみ|のダメージ|中の敵|による)$/.test(named[2])) {
        if (named[1] !== attack.type) return false;
        return attack.name ? named[2] === attack.name : null;
      }
      var element = ATTACK_ELEMENT.exec(part);
      if (element) return attack.element ? element[1] === attack.element : null;
      return null;
    });
    if (verdicts.includes(true)) return true;
    return verdicts.includes(null) ? null : false;
  }


  var VERIFIED_ABLOOM = {
    "フィオニー・レファエラ": ["炎で処す", "魂狩る燼火"],
    "ヴェリナ・エガード": ["旋風・竜巻の爆発（風化）", "終結重撃・風属性状態異常"],
    "南宮羽": ["天才アイドル・トレモロ解除"],
    "アリア": ["アリア本人"],
    "プロメイア": ["逆さ磔の冷月", "磔刑、罪凍つるまで", "氷刑消費"],
    "ビビアン": ["花咲き羽落つ"]
  };

  var POTENTIAL_ABLOOM = {
    "グレース": ["ポテンシャル・パルス"],
    "バーニス・ホワイト": ["ポテンシャル・ヒートフレア・メソッド"]
  };

  function hasPotentialAbloom(agent) {
    return Object.prototype.hasOwnProperty.call(POTENTIAL_ABLOOM, agent);
  }

  function anomalyAttackOptions(db, agent, mindscape, potential, potentialStage) {
    var choices = (VERIFIED_ABLOOM[agent] || []).map(function (variant) { return ["狂咲", variant]; });
    if (hasPotentialAbloom(agent) && potential === "released" &&
        Number.isInteger(potentialStage) && potentialStage >= 1 && potentialStage <= 6) {
      choices.push(["狂咲", POTENTIAL_ABLOOM[agent][0]]);
    }
    if (agent === "ビビアン" && mindscape >= 6) choices.push(["狂咲", "スカートフロート・悠落（M6）"]);
    if (agent === "プロメイア" && mindscape >= 6) choices.push(["狂咲", "物語は続く（M6追加）"]);
    if (agent === "南宮羽" && mindscape >= 6) choices.push(["狂咲", "天使の妄想・トレモロ改"]);
    if (agent === "フィオニー・レファエラ" && mindscape >= 4) choices.push(["狂咲", "M4追加狂咲"]);
    if (agent === "ヴェリナ・エガード") choices.push(["乱流", ""]);
    else if (agent === "レミエール・ダン") choices.push(["耀変", ""]);
    else if (db?.agent_master?.[agent]?.role === "異常") choices.push(["混沌", ""]);
    return choices;
  }


  var DERIVED_RULES = {
    "V-9": ["乱流"], "VM-2": ["乱流"], "RM-2": ["耀変"],
    "PR-02": ["狂咲"], "FM-9": ["狂咲"], "YG-3": ["混沌"], "YZ-04": ["混沌"],
    "F-9": ["狂咲", "炎で処す"], "F-CINDER-CRIT": ["狂咲", "魂狩る燼火"],
    "ARM-006": ["狂咲", "アリア本人"]
  };
  var DERIVED_CONDITIONS = {
    "F-8": "炎蝕・追加能力と派生種別への適用を確認する必要があります。",
    "F-13": "炎蝕の対象と、選択した派生ダメージへの適用が未確定です。",
    "FM-1": "炎蝕中の対象範囲と派生種別への適用が未確定です。",
    "RM-6": "幻色を持つ敵・異常メンバー・派生種別の条件確認が必要です。",
    "VB-004": "元の状態異常が侵蝕か未指定です。",
    "ALM-03": "元の状態異常が物理属性か未指定です。"
  };

  function anomalyApplicability(group, item, attack) {
    if (item.effect_id === "RX-A6" &&
        ["狂咲", "乱流", "混沌", "極性混沌", "耀変"].includes(attack.type)) return { status: "not_applicable" };
    if (["透徹", "鋭撃", "暴傷"].includes(attack.type)) {
      return specialDamageApplicability(group, item, attack);
    }
    if (group.category === "rupture_crit_dmg") return { status: "not_applicable" };
    if (attack.type === "狂咲" && attack.variant === "M4追加狂咲" &&
        (item.effect_id === "F-9" || item.effect_id === "F-CINDER-CRIT")) {
      return { status: "not_applicable" };
    }
    var rule = DERIVED_RULES[item.effect_id];
    if (rule) {
      return rule[0] === attack.type && (!rule[1] || rule[1] === attack.variant)
        ? { status: "applicable" } : { status: "not_applicable" };
    }
    if (group.category === "crit_dmg" || group.category === "crit_dmg_scoped" ||
        group.category === "break_value" || /異常掌握|蓄積/.test(group.label || "") ||
        (group.scope != null && NAMED_ATTACK.test(group.scope))) return { status: "not_applicable" };
    if (/狂咲|乱流|混沌|耀変/.test(group.scope || "") && !group.scope.includes(attack.type)) {
      return { status: "not_applicable" };
    }
    var condition = DERIVED_CONDITIONS[item.effect_id];
    return condition ? { status: "conditional", reason: condition } :
      { status: "unknown", reason: "選択した派生ダメージでの適用・参照時点の根拠が未確定です。" };
  }

  function specialDamageApplicability(group, item, attack) {
    var crit = group.category || "";
    if (/^(?:crit_|anomaly_crit_|stat:会心)/.test(crit)) return { status: "not_applicable" };
    if (crit === "rupture_crit_dmg") {
      if (attack.type === "透徹") return { status: "not_applicable" };
      if (["CL-11", "SBR-006", "WE-ISS-2"].includes(item.effect_id)) return { status: "applicable" };
      return { status: "conditional", reason: "暴傷の対象属性または発動条件を個別に確認する必要があります。" };
    }
    var scope = group.scope || "";
    var typed = /^(?:(物理|炎|氷|電気|エーテル|風)属性(?:の)?)?(透徹|鋭撃)ダメージ$/.exec(scope);
    if (typed) {
      if (typed[2] !== attack.type) return { status: "not_applicable" };
      if (typed[1] && !attack.element) {
        return { status: "conditional", reason: "対象属性の指定が必要です。" };
      }
      return { status: !typed[1] || typed[1] === attack.element ? "applicable" : "not_applicable" };
    }
    return { status: "unknown", reason: "技・属性・一般与ダメージとの合成は未確認です。" };
  }


  function elementalDamageScope(text) {
    var parts = (text || "").split(/[・、／]/);
    var types = parts.map(function (part) {
      return /^(物理|炎|氷|電気|エーテル|風)(?:属性)?(?:ダメージ)?$/.exec(part)?.[1];
    });
    return types.every(Boolean) ? types : null;
  }

  function damageResistanceKind(category) {
    return /^res_(?:ignore|down):(全(?:属性)?(?:ダメージ)?|(?:物理|炎|氷|電気|エーテル|風)(?:属性)?(?:ダメージ)?)$/.exec(category)?.[1] ||
      /^stat:((?:全|物理|炎|氷|電気|エーテル|風)属性)ダメージ耐性(?:低下)?$/.exec(category)?.[1] || "";
  }

  function independentDamageBucket(category) {
    if (/^stat:.*透徹ダメージ$/.test(category)) return "sheer";
    if (/^stat:.*鋭撃ダメージ$/.test(category)) return "sharp";
    return category === "rupture_crit_dmg" ? "rupture_crit" : "";
  }


  var hrOutputs = Object.freeze([
    ["thunder", "追雷", "電気追加ダメージ", "覚醒した飛天の弦・斬がブレイク中の敵に命中"],
    ["zanshin", "残心", "終結スキル", "本人が残心を発動"],
    ["flowers", "残心・飛花", "終結スキル", "覚醒した残心の後に独立して自動発生"]
  ].map(function (row) {
    return Object.freeze({
      outputKey: "REL21395382/1201/" + row[0], revision: 21395382,
      agent: "悠真", owner: "悠真", name: row[1], type: row[2], element: "電気",
      event: row[3], label: row[1] + "（本人・電気／" + row[3] + "と仮定）"
    });
  }));

  function hrEvidence(id) {
    if (id === "HR-P-CRIT") return "会心率の範囲根拠。払暁（HR-1）への追加加算なし。";
    if (id === "HR-P-CRIT-DMG") return "会心ダメージの資料上の範囲拡張。才覚の参照時点が未確定のため新規適用は保留。";
    return "";
  }

  function hrExtension(attack, context, item) {
    if (!context || !Number.isInteger(context.slot) || context.slot < 0 || context.slot > 2 ||
        context.agent !== "悠真" || item.owner !== context.agent ||
        item.instanceId !== context.slot + ":HR-1" || attack.ownerSlot !== context.slot) return null;
    if (context.potential === "not_released") return false;
    if (context.potential !== "released" || !Number.isInteger(context.potentialStage) ||
        context.potentialStage < 1 || context.potentialStage > 6) return null;
    var output = hrOutputs.find(function (o) { return o.outputKey === attack.outputKey; });
    if (!output || attack.variant || attack.silverStarCheck || attack.anomaly ||
        !["revision","agent","owner","type","element","name","event"].every(function (key) {
          return attack[key] === output[key];
        })) return null;
    return true;
  }

  function attackTotals(groups, attack, options) {
    var allStats = options?.allStats;
    var results = new Map();
    var pending = new Map();
    var separate = [];
    var seen = new Set();
    groups.forEach(function (group) {
      var category = group.category || "";
      if (!allStats && !/^(?:dmg_(?:general|scoped|element:[^:]+)|crit_dmg(?:_scoped)?|anomaly_crit_dmg)$/.test(category)) return;
      var elemental = category.startsWith("dmg_element:");
      var elementText = elemental ? category.slice("dmg_element:".length) : "";
      var dashOnly = elementText === "ダッシュ攻撃の電気";
      var attributes = elementalDamageScope(dashOnly ? "電気" : elementText);
      var resistanceKind = damageResistanceKind(category);
      var resistance = resistanceKind && !resistanceKind.startsWith("全")
        ? resistanceKind.replace(/(?:属性|ダメージ)+$/g, "") : "";
      if (resistance && attack.element && attack.element !== resistance) return;
      if (attributes && attack.element && !attributes.includes(attack.element)) return;
      var match = attack.anomaly ? null : attackScopeMatch(group.scope, attack);
      if (elemental && !attack.anomaly) {
        if (dashOnly) {
          match = attack.type === "ダッシュ攻撃" && group.scope === "ダッシュ攻撃の電気属性ダメージ" ? true : false;
        } else if (elementalDamageScope(group.scope)) {
          match = attack.element ? elementalDamageScope(group.scope).includes(attack.element) : null;
        }
        if ((!attributes || !attack.element) && match !== false) match = null;
      }
      if (!attack.anomaly && /への追加攻撃$/.test(group.scope || "")) {
        match = attack.type === "追加攻撃" ? null : false;
      }

      var clm5ThirdSlash = match === false && !attack.anomaly && !attack.variant &&
        category === "dmg_scoped" && group.unit === "ratio" &&
        attack.type === "通常攻撃" && attack.name === "血の誓約・鍛星 3段目連続斬撃" &&
        group.scope?.split("／").includes("通常攻撃:血の誓約・鍛星 3段目");
      var hrCandidate = group.category === "crit_rate" && group.scope === "ダッシュ攻撃：飛天の弦・斬" &&
        (attack.outputKey != null || hrOutputs.some(function (o) { return o.name === attack.name; }));
      if (match === false && !clm5ThirdSlash && !hrCandidate) return;
      group.items.forEach(function (item) {
        if (clm5ThirdSlash && item.effect_id !== "CLM-5") return;
        if (!(item.counted || (allStats && item.separate)) || seen.has(item.instanceId)) return;
        var decision = attack.anomaly ? anomalyApplicability(group, item, attack) : null;
        if (attack.anomaly && resistanceKind && !category.startsWith("res_ignore:") &&
            isGeneralBuffScope(group.scope)) decision = { status: "applicable" };
        if (hrEvidence(item.effect_id)) return;
        var scopeMatch = clm5ThirdSlash ? true : match;
        if (hrCandidate && item.effect_id === "HR-1") {
          scopeMatch = hrExtension(attack, options?.hr, item);
        }
        if (item.effect_id === "HR-3" && attack.outputKey != null) return;
        if (!attack.anomaly && ["ZAM-2", "ZAM-7"].includes(item.effect_id)) {
          if (item.effect_id === "ZAM-7" && attack.silverStarSourceActive === false) return;
          scopeMatch = attack.type !== "追加攻撃" || attack.silverStar === false ? false :
            attack.silverStar === true ? true : null;
        }
        if (scopeMatch === false) return;
        if (decision?.status === "not_applicable") return;
        if ((decision && decision.status !== "applicable") || (!decision && scopeMatch === null) ||
            (resistance && !attack.element)) {
          pending.set(item.instanceId, decision ? Object.assign({}, item, { applicability: decision }) : item);
          return;
        }
        seen.add(item.instanceId);
        pending.delete(item.instanceId);
        if (item.separate) {
          separate.push({ category: category, label: group.label, unit: group.unit,
            total: item.value, items: [item], separate: true });
          return;
        }
        var pool = resistanceKind && group.unit === "ratio" ? "damage_resistance_adjustment"
          : !attack.anomaly && attributes && attack.element && group.unit === "ratio"
          ? "dmg_general"
          : allStats && group.scope !== null && category === "crit_dmg_scoped" && group.unit === "ratio"
            ? "crit_dmg" : category;
        var key = JSON.stringify([pool, group.unit]);
        if (!results.has(key)) results.set(key, { category: pool,
          label: pool === "damage_resistance_adjustment" ? "ダメージ耐性補正（低下・無視）" :
            pool === category ? group.label : aggregationCategoryLabel(pool),
          unit: group.unit, total: 0, items: [] });
        var row = results.get(key);
        var value = pool === "damage_resistance_adjustment" &&
          (/^res_(?:ignore|down):/.test(category) || category.endsWith("耐性低下"))
          ? -Math.abs(item.value) : item.value;
        row.total += value;
        row.items.push(pool === "damage_resistance_adjustment" ? Object.assign({}, item, { value: value }) : item);
      });
    });
    var output = Array.from(results.values()).concat(separate);
    output.forEach(function (row) {
      if (row.category === "dmg_general" && row.items.some(function (item) {
        return item.category?.startsWith("dmg_element:");
      })) row.label = "与ダメージ（一般・" + attack.element + "属性）";
    });
    return { groups: output, pending: Array.from(pending.values()) };
  }




  var SOURCE_COVERAGE = {
    "アストラ・ヤオ": ["AS-1", "AS-2", "AS-3", "ASM-2"],
    "ヴェリナ・エガード": ["VM-2", "VM-3"],
    "Kaboom the Cannon": ["WE-KAB-1"],
    "ニコ・デマラ": ["NK-2", "NK-1"],
    "蒼角": ["SK-3"],
    "リナ": ["RNM-6"],
    "千夏": ["SNM-2-ATK", "SNM-4-DMG"],
    "パイパー": ["PP-06"],
    "トリガー": ["TGM-4"]
  };

  function sourceCoverage(db, providers, aggregation, totals) {
    var registrations = db.effects;
    var groups = Object.values(totals.members).concat(totals.enemy)
      .flatMap(function (section) { return section.groups; });
    var included = new Set(groups.flatMap(function (group) {
      return group.items.filter(function (item) { return item.counted || item.separate; })
        .map(function (item) { return item.instanceId; });
    }));
    var held = new Set(totals.heldBack.map(function (row) { return row.entry.instanceId; }));
    return providers.flatMap(function (provider) {
      return (SOURCE_COVERAGE[provider.owner] || []).map(function (id) {
        var item = { id: id, owner: provider.owner };
        if (!registrations.some(function (effect) { return effect.effect_id === id; })) {
          return Object.assign(item, { status: "未登録疑い" });
        }
        var instance = provider.member + ":" + id;
        var active = aggregation.confirmed.find(function (entry) { return entry.instanceId === instance; });
        if (held.has(instance) || aggregation.uncertain.some(function (entry) { return entry.instanceId === instance; })) {
          return Object.assign(item, { status: "安全保留" });
        }
        if (!active) {
          var missing = aggregation.notApplicable.find(function (entry) { return entry.instanceId === instance; });
          return Object.assign(item, { status: missing?.activationStatus === "unset" ||
            missing?.resolutionStatus === "unresolved" ? "安全保留" : "正常な条件不成立・対象外" });
        }
        if (active.resolutionStatus === "unresolved" || active.unresolvedRecipients.length) {
          return Object.assign(item, { status: "安全保留" });
        }
        var expected = active.targetType === "enemy" || active.appliedRecipients.length > 0;
        return Object.assign(item, { status: included.has(instance) ? "登録済み・適用済み" :
          expected ? "集計・表示漏れ疑い" : "対象外" });
      });
    });
  }

  function formatTotalsText(res, party, opts) {
    var lines = ["【バフ・デバフ合計（集計処理）】",
      "※ 合計はバフ・デバフの効果量のみです。未確定・合算保留の効果は含みません。"];
    var uncertainTotal = 0;
    Object.keys(res.members || {}).forEach(function (k) {
      uncertainTotal += res.members[k].uncertainCount || 0;
    });
    var held = new Set((res.heldBack || []).map(function (item) { return item.entry.instanceId; }));
    Object.values(res.members || {}).concat(res.enemy || []).forEach(function (recipient) {
      (recipient.groups || []).forEach(function (group) {
        group.items.forEach(function (item) {
          if (item.heldReason === "aggregation_rule_unknown") held.add(item.instanceId);
        });
      });
    });
    if (held.size || uncertainTotal) {
      lines.push("※ 合算保留 " + held.size + "件 / 未確定 " +
        uncertainTotal + "件（いずれも合計には含みません）");
    }
    function groupLine(g) {
      return "  " + g.label + (g.scope ? "［" + g.scope + "］" : "") + ": " +
        formatValue(g.total, g.unit) +
        (g.flags.assumedActivation ? "（発動仮定を含む）" : "") +
        (g.flags.maxAssumed ? "（最大値仮定を含む）" : "") +
        (g.flags.manualValue ? "（手動追加を含む）" : "");
    }
    Object.keys(res.members).sort().forEach(function (k) {
      var mi = Number(k);
      var gs = res.members[k].groups.filter(function (g) { return g.total !== null && !opts?.omitCategory?.(g.category, g.scope); });
      if (!gs.length) return;
      lines.push("メンバー" + (mi + 1) +
        (party && party[mi] && party[mi].agent ? "：" + party[mi].agent : ""));
      gs.forEach(function (g) { lines.push(groupLine(g)); });
    });
    var egs = res.enemy.groups.filter(function (g) { return g.total !== null && !opts?.omitCategory?.(g.category, g.scope); });
    if (egs.length) {
      lines.push("敵へのデバフ");
      egs.forEach(function (g) { lines.push(groupLine(g)); });
    }
    return lines.join("\n");
  }

  function isSilverStarEffect(id) {
    return ["ZAM-1", "ZAM-2", "ZAM-7", "ZAM-9", "ZAM-10", "ZAMM-4"].includes(id);
  }

  return {
    SILVER_STAR_ATTACK_KEY: "追加攻撃:銀星の適用確認:",
    isSilverStarEffect: isSilverStarEffect,
    NA: NA, isNA: isNA, isValid: isValid, isNum: isNum,
    canonicalUnit: canonicalUnit, isPercentUnit: isPercentUnit,
    toCanonicalValue: toCanonicalValue,
    percentToRatio: percentToRatio, ratioToPercent: ratioToPercent,
    formatValue: formatValue,
    CLASS_LABELS: CLASS_LABELS, CLASS_ORDER: CLASS_ORDER,
    classifyEffect: classifyEffect,
    activationKind: activationKind, activationClass: activationClass,
    combatActivationClass: combatActivationClass,
    stackCategoriesOf: stackCategoriesOf,
    isConditional: isConditional,
    resolveTarget: resolveTarget, resolveRecipients: resolveRecipients,
    recipientOptsFor: recipientOptsFor,
    abilityKey: abilityKey, findAbility: findAbility, evaluateAbility: evaluateAbility,
    validateManualReferenceValue: validateManualReferenceValue,
    pickLeveledValue: pickLeveledValue, pickParameterValue: pickParameterValue,
    memberSkillLevel: memberSkillLevel,
    resolveExactValue: resolveExactValue,
    resolveDisplayValue: resolveDisplayValue,
    partyCountFor: partyCountFor,
    CONVERSION_AUTO_ENABLED: CONVERSION_AUTO_ENABLED,
    parseConversionRule: parseConversionRule,
    makeInstanceId: makeInstanceId, parseInstanceId: parseInstanceId,
    normalizeDiscs: normalizeDiscs,
    extractPartyEffects: extractPartyEffects, isDisplayExcludedEffect: isDisplayExcludedEffect,
    extractConditionDefs: extractConditionDefs,
    defaultInstanceState: defaultInstanceState,
    resolveModifications: resolveModifications,
    resolveInstances: resolveInstances,
    isInstanceActive: isInstanceActive,
    validateParty: validateParty,
    buildAggregationInput: buildAggregationInput,
    abilityCoverage: abilityCoverage,
    summarizeAggregationByCategory: summarizeAggregationByCategory,
    hrOutputs: hrOutputs, hrEvidence: hrEvidence,
    aggregateStats: aggregateStats, attackTotals: attackTotals, damageResistanceKind: damageResistanceKind, independentDamageBucket: independentDamageBucket,
    sourceCoverage: sourceCoverage, hasPotentialAbloom: hasPotentialAbloom, anomalyAttackOptions: anomalyAttackOptions, anomalyApplicability: anomalyApplicability, isGeneralBuffScope: isGeneralBuffScope, ATTACK_TYPES: ATTACK_TYPES,
    aggregationCategoryLabel: aggregationCategoryLabel,
    deriveCalculationCategory: deriveCalculationCategory,
    defaultRuleForCategory: defaultRuleForCategory,
    validateCategoryUnit: validateCategoryUnit,
    expectedUnitsForCategory: expectedUnitsForCategory,
    isTotalExcludedCategory: isTotalExcludedCategory,
    aggregationScopeKey: aggregationScopeKey,
    AGGREGATION_RULES: AGGREGATION_RULES,
    STAT_INPUT_DEFS: STAT_INPUT_DEFS,
    statDefByLabel: statDefByLabel,
    emptyStatInputs: emptyStatInputs,
    summarizeStatInputs: summarizeStatInputs,
    ENEMY_ATTRIBUTES: ENEMY_ATTRIBUTES,
    emptyEnemyInputs: emptyEnemyInputs,
    summarizeEnemyInputs: summarizeEnemyInputs,
    buildResultView: buildResultView,
    formatTotalsText: formatTotalsText,
    effectTargetScope: effectTargetScope,
    statOrderRank: statOrderRank,
    enemyStatRank: enemyStatRank,
    isAuxiliaryEffect: isAuxiliaryEffect,
    formatBuffAmount: formatBuffAmount,
    resolveReferenceApplication: resolveReferenceApplication,
    summarizeReferenceApplication: summarizeReferenceApplication,
    resolveBuffDisplay: resolveBuffDisplay,
    buildBuffView: buildBuffView,
    buildCopyText: buildCopyText
  };
})();
