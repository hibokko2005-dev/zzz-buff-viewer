
window.ZZZCatalog = (function () {
  "use strict";
  var DS = window.ZZZDataStore, L = window.ZZZLogic, UI = window.ZZZUI;
  var esc = UI.esc;

  function cat() { return window.ZZZApp.state.catalog; }

  function ownerNames(type) {
    if (type === "agent") return DS.agentNames();
    if (type === "w_engine") return DS.engineNames();
    return DS.discNames();
  }

  function renderControls() {
    var c = cat();
    var typeSel = document.getElementById("cat-type");
    var ownerSel = document.getElementById("cat-owner");
    typeSel.value = c.ownerType;
    var names = ownerNames(c.ownerType);
    if (names.indexOf(c.owner) < 0) c.owner = names.length ? names[0] : "";

    var kind = c.ownerType === "w_engine" ? "w_engine" : c.ownerType === "disc" ? "disc" : "agent";
    ownerSel.innerHTML = names.map(function (n) {
      return '<option value="' + esc(n) + '"' + (n === c.owner ? " selected" : "") + ">" +
        esc(kind === "w_engine" ? DS.engineLabel(n) : DS.displayName(kind, n)) + "</option>";
    }).join("");
    var types = {};
    DS.effectsByOwner(c.owner).forEach(function (e) {
      if (L.isValid(e.source_type)) types[e.source_type] = true;
    });
    var stSel = document.getElementById("cat-source-type");
    var cur = c.sourceType;
    stSel.innerHTML = '<option value="">すべて</option>' + Object.keys(types).sort().map(function (t) {
      return '<option value="' + esc(t) + '"' + (t === cur ? " selected" : "") + ">" + esc(t) + "</option>";
    }).join("");
    if (cur && !types[cur]) c.sourceType = "";

  }

  function currentEffects() {
    var c = cat();
    var q = (c.query || "").trim();
    var cats = { agent: ["agent"], w_engine: ["w_engine"], disc: ["disc"] }[c.ownerType] || ["agent"];
    if (c.showExcluded) cats.push("excluded");
    if (c.showConditions) cats.push("conditions");
    return DS.effectsByOwner(c.owner).filter(function (e) {
      if (cats.indexOf(e.category) < 0) return false;
      if (c.sourceType && e.source_type !== c.sourceType) return false;
      if (q) {

        var kind = c.ownerType === "w_engine" ? "w_engine" : c.ownerType === "disc" ? "disc" : "agent";
        var info = (DS.getDB() && DS.getDB().display_names &&
          DS.getDB().display_names[kind] && DS.getDB().display_names[kind][c.owner]) || {};
        var hay = [e.effect_name, e.target_stat, e.owner, e.source_name, e.trigger,
          info.name_ja, info.name_en]
          .filter(Boolean).join(" ");
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
  }

  function catalogCard(effect, options) {
    var evidence = L.hrEvidence(effect.effect_id);
    if (!evidence) return UI.renderEffectCard(effect, options);
    return '<article class="effect-card"><strong>' + esc(effect.effect_name) + '</strong><p>' +
      esc(effect.effect_id + " ／ 覚醒I〜VI ／ " + evidence) + '</p></article>';
  }

  function renderResults() {
    var wrap = document.getElementById("cat-results");
    var c = cat();
    var list = currentEffects();
    var ctx = {
      refinement: c.refinement || 1,

      skillLevel: c.skillLevel || 12,
      coreSkill: c.coreSkill || 7
    };
    var kind = c.ownerType === "w_engine" ? "w_engine" : c.ownerType === "disc" ? "disc" : "agent";
    var html = '<p class="summary-line">' + esc(DS.displayName(kind, c.owner)) +
      " の効果: " + list.length + " 件</p>";
    if (!list.length) {
      html += '<p class="empty-note">条件に合う効果がありません。</p>';
    } else {

      var main = list.filter(function (e) { return !L.isAuxiliaryEffect(e); });
      var aux = list.filter(function (e) { return L.isAuxiliaryEffect(e); });
      if (main.length) {
        html += '<div class="card-list">' + main.map(function (e) {
          return catalogCard(e, { values: DS.getEffectValues(e.effect_id), ctx: ctx });
        }).join("") + "</div>";
      }
      if (aux.length) {
        html += '<details class="phase5-details"><summary>その他の効果 ' + aux.length + '件</summary>' +
          '<div class="card-list">' + aux.map(function (e) {
            return catalogCard(e, { values: DS.getEffectValues(e.effect_id), ctx: ctx });
          }).join("") + "</div></details>";
      }
    }
    wrap.innerHTML = html;
  }

  var reverseGroups = [
    ["基本ステータス", [
      ["攻撃力", /^(?:atk_(pct|flat)|stat:攻撃力（ランダム発動）)$/],
      ["会心率", /^(?:crit_rate)$/],
      ["会心ダメージ", /^(?:crit_dmg(_scoped)?)$/],
      ["与ダメージ", /^(?:dmg_(general|scoped)|stat:.*与ダメージ.*)$/],
      ["属性ダメージ", /^(?:dmg_element:.+)$/],
      ["HP上限", /^(?:hp_(pct|flat))$/],
      ["防御力", /^(?:def_(pct|flat))$/],
      ["透徹力", /^(?:(resource|stat):透徹力)$/],
      ["最終ダメージ", /^(?:stat:最終ダメージ)$/],
      ["透徹ダメージ", /^(?:stat:.*透徹ダメージ)$/],
      ["鋭撃ダメージ", /^(?:stat:.*鋭撃ダメージ)$/]
    ]],
    ["状態異常", [
      ["異常マスタリー", /^(?:anomaly_prof|stat:異常マスタリー（ランダム発動）)$/],
      ["異常掌握", /^(?:mastery_(pct|flat))$/],
      ["状態異常蓄積効率", /^(?:anomaly_buildup(:.+)?|stat:.*状態異常蓄積効率.*)$/],
      ["状態異常ダメージ", /^(?:anomaly_dmg|stat:状態異常ダメージ.*)$/],
      ["状態異常会心率", /^(?:stat:会心率（状態異常ダメージ）)$/],
      ["状態異常会心ダメージ", /^(?:anomaly_crit_dmg)$/],
      ["混沌ダメージ", /^(?:(mult|stat):混沌ダメージ(倍率)?|stat:状態異常ダメージ.*混沌ダメージ.*)$/],
      ["狂咲ダメージ", /^(?:(mult|stat):.*狂咲ダメージ.*)$/],
      ["乱流ダメージ", /^(?:mult:乱流ダメージ倍率|stat:与ダメージ（風化・乱流）)$/],
      ["耀変ダメージ", /^(?:mult:耀変ダメージ倍率)$/],
      ["昇華倍率", /^(?:mult:昇華倍率.*)$/],
      ["極性混沌ダメージ", /^(?:mult:極性混沌ダメージ倍率)$/],
      ["状態異常蓄積値補正", /^(?:stat:.*状態異常蓄積値.*)$/],
      ["種類別状態異常ダメージ", /^(?:stat:(強撃|感電|侵蝕|風化|渦・風化)ダメージ)$/]
    ]],
    ["防御・耐性", [
      ["防御力低下", /^(?:def_down)$/],
      ["防御力無視", /^(?:def_ignore)$/],
      ["貫通率", /^(?:pen_rate)$/],
      ["貫通値", /^(?:pen_flat)$/],
      ["属性耐性低下", /^(?:res_down:.+|stat:.*属性ダメージ耐性低下)$/],
      ["属性耐性無視", /^(?:res_ignore:.+)$/],
      ["状態異常蓄積耐性低下", /^(?:stat:.*状態異常蓄積耐性(低下|ダウン.*))$/],
      ["状態異常蓄積耐性無視", /^(?:stat:.*状態異常蓄積耐性無視)$/],
      ["被ダメージ上昇", /^(?:taken_.+|stat:被ダメージ(上昇|（.*）)|stat:被混沌ダメージ|stat:連携スキル与ダメージ（被弾側）)$/],
      ["被ダメージ低下", /^(?:taken_.+|stat:被ダメージ低下)$/],
      ["与ダメージ低下（攻撃者）", /^(?:stat:与ダメージ低下（攻撃者）)$/]
    ]],
    ["その他", [
      ["衝撃力", /^(?:impact_(pct|flat))$/],
      ["ブレイク値", /^(?:break_value|stat:.*ブレイク(値|蓄積量))$/],
      ["ブレイク弱体倍率", /^(?:mult:ブレイク弱体倍率|mult:ブレイクダメージ倍率)$/],
      ["暴傷ダメージ", /^(?:rupture_crit_dmg)$/],
      ["エネルギー自動回復", /^(?:energy_regen_(pct|rate)|resource:エネルギー自動回復)$/],
      ["HP回復効果・回復量補正", /^(?:heal:HP回復効果)$/],
      ["シールド生成量・耐久補正", /^(?:shield:シールド生成量)$/],
      ["エネルギー獲得・生成効率", /^(?:stat:エネルギー(回復|獲得|生成)効率)$/],
      ["デシベル獲得補正", /^(?:stat:デシベル(値)?獲得(効率|量))$/],
      ["スキル倍率補正", /^(?:mult:スキルダメージ倍率|mult:手榴弾ダメージ倍率|mult:ダメージ倍率)$/],
      ["ベール弱体倍率上限", /^(?:mult:ベール弱体倍率上限)$/],
      ["かっとばせ効果補正", /^(?:mult:かっとばせバフ効果)$/],
      ["ミアズマ汚染軽減", /^(?:stat:ミアズマ汚染の被量低下)$/]
    ]]
  ];

  var providerKinds = [["agent", "エージェント"], ["w_engine", "音動機"], ["disc", "ディスク"]];
  var reverseRules = reverseGroups.flatMap(function (group) { return group[1]; });

  function classifyReverse(effect, registeredOwners) {
    var code = effect.calculation_category || "";
    var stat = effect.target_stat;
    var id = effect.effect_id;
    if (effect.category === "conditions") return { reason: "補助・状態定義", categories: [] };
    if (effect.category === "excluded") return { reason: "既存の対象外台帳", categories: [] };
    if (!registeredOwners.get(effect.category)?.has(effect.owner)) return { reason: "提供元未登録", categories: [] };
    if (effect.quality_level === "Q0") return { reason: "根拠不足（Q0）", categories: [] };

    if (id === "YGM-2-POLAR") return { reason: "反応の基礎倍率", categories: [] };
    if (code === "resource:透徹力" &&
        !["reference", "leveled", "fixed", "leveled_reference"].includes(effect.value_type)) {
      return { reason: "透徹力の補正根拠不足", categories: [] };
    }
    var categories = reverseRules.filter(function (rule) { return rule[1].test(code); })
      .map(function (rule) { return rule[0]; });
    if (effect.target_type === "enemy" && /低下|ダウン/.test(effect.effect_name || "")) {
      if (/^stat:.*属性ダメージ耐性$/.test(code)) categories = ["属性耐性低下"];
      if (/^stat:.*状態異常蓄積耐性(（.*）)?$/.test(code)) categories = ["状態異常蓄積耐性低下"];
    }
    if (stat === "会心率（狂咲）") categories = ["状態異常会心率"];
    if (["ASM-4A", "NKM-6"].includes(id)) categories = ["状態異常蓄積値補正"];
    if (code === "stat:与ダメージ（風化・乱流）") {
      categories = ["種類別状態異常ダメージ", "乱流ダメージ"];
    }
    if (categories.includes("被ダメージ上昇") || categories.includes("被ダメージ低下")) {
      var mitigation = code === "stat:被ダメージ低下" ||
        /被ダメージ(軽減|低下)|^.*中の軽減/.test(effect.effect_name || "");
      categories = categories.filter(function (category) {
        if (category === "被ダメージ低下") return mitigation;
        if (category === "被ダメージ上昇") return !mitigation && effect.target_type === "enemy";
        return true;
      });
    }
    if (categories.includes("与ダメージ") &&
        (effect.target_type === "enemy" || code === "stat:与ダメージ低下（攻撃者）")) {
      categories = categories.filter(function (category) { return category !== "与ダメージ"; });
    }

    if (id === "BNM-01") categories = ["与ダメージ低下（攻撃者）"];
    if (id === "LY-05") categories = ["被ダメージ上昇"];
    if (id === "RBM-1") categories = ["シールド生成量・耐久補正"];
    if (id === "SN-02") categories = ["会心ダメージ"];
    if (id === "CLM-2") categories = ["種類別状態異常ダメージ"];
    var reason = categories.length ? "" :
      /^(base_stat:|resource:|count:|duration:)/.test(code) ? "基礎値・リソース・回数・時間" :
      /^(heal:|shield:)/.test(code) ? "直接回復・付与・個別耐久または根拠不足" :
      !code || /耐性/.test(stat || "") ? "方向・種別または計算区分の根拠不足" :
      "戦闘補正として区分未確定または対象外";
    return { categories: categories, reason: reason };
  }

  function reverseIndex() {
    var owners = new Map(providerKinds.map(function (kind) { return [kind[0], new Set(ownerNames(kind[0]))]; }));
    var index = new Map();
    DS.allEffects().forEach(function (effect) {
      classifyReverse(effect, owners).categories.forEach(function (category) {
        if (!index.has(category)) index.set(category, new Map());
        index.get(category).set(effect.effect_id, effect);
      });
    });
    return index;
  }

  var indexedDB;
  var indexedCategories;

  function renderCandidates() {
    var category = document.getElementById("cat-candidate-category").value;
    var panel = document.getElementById("cat-candidates");
    var effects = indexedCategories.get(category);
    if (!effects) { panel.textContent = ""; return; }
    var providers = new Map();
    effects.forEach(function (effect) {
      if (!providers.has(effect.category)) providers.set(effect.category, new Map());
      var owners = providers.get(effect.category);
      if (!owners.has(effect.owner)) owners.set(effect.owner, []);
      owners.get(effect.owner).push(effect);
    });
    var html = providerKinds.map(function (kind) {
      var owners = providers.get(kind[0]);
      if (!owners) return "";
      var rows = Array.from(owners, function (entry) {
        var cards = entry[1].map(function (effect) {
          return '<div data-reverse-effect="' + esc(effect.effect_id) + '">' +
            catalogCard(effect, { values: DS.getEffectValues(effect.effect_id),
              ctx: { refinement: 1, skillLevel: 12, coreSkill: 7 }, reverse: true }) + '</div>';
        }).join("");
        return '<details class="reverse-owner"><summary>' + esc(DS.displayName(kind[0], entry[0])) +
          "（" + entry[1].length + "効果）</summary>" + cards + "</details>";
      }).join("");
      return "<section><h3>" + kind[1] + "</h3>" + rows + "</section>";
    }).join("");
    panel.innerHTML = '<p class="summary-line">' + effects.size +
      '効果。掲載は編成での発動・適用を示すものではありません。</p><div class="reverse-groups">' + html + '</div>';
  }

  function renderReverseControls() {
    if (indexedDB === DS.getDB()) return;
    indexedDB = DS.getDB();
    indexedCategories = reverseIndex();
    document.getElementById("cat-candidate-category").innerHTML = '<option value="">区分を選択</option>' +
      reverseGroups.map(function (group) {
        var options = group[1].filter(function (rule) { return indexedCategories.has(rule[0]); })
          .map(function (rule) { return '<option>' + esc(rule[0]) + '</option>'; }).join("");
        return '<optgroup label="' + esc(group[0]) + '">' + options + '</optgroup>';
      }).join("");
    renderCandidates();
  }

  function render() {
    if (!DS.getDB()) return;
    renderControls();
    renderResults();
    renderReverseControls();
  }

  function bind() {

    document.getElementById("cat-candidate-category").addEventListener("change", renderCandidates);
    document.getElementById("cat-type").addEventListener("change", function (ev) {
      var c = cat();
      c.ownerType = ev.target.value; c.sourceType = "";
      c.owner = ownerNames(c.ownerType)[0] || "";
      window.ZZZApp.save(); render();
    });
    document.getElementById("cat-owner").addEventListener("change", function (ev) {
      var c = cat();
      c.owner = ev.target.value; c.sourceType = "";
      window.ZZZApp.save(); render();
    });
    document.getElementById("cat-source-type").addEventListener("change", function (ev) {
      var c = cat();
      c.sourceType = ev.target.value; window.ZZZApp.save(); renderResults();
    });
    document.getElementById("cat-query").addEventListener("input", function (ev) {
      var c = cat();
      c.query = ev.target.value; window.ZZZApp.save(); renderResults();
    });
    document.getElementById("cat-refinement").addEventListener("change", function (ev) {
      var c = cat();
      c.refinement = Number(ev.target.value); window.ZZZApp.save(); renderResults();
    });
    document.getElementById("cat-show-excluded").addEventListener("change", function (ev) {
      var c = cat();
      c.showExcluded = ev.target.checked; window.ZZZApp.save(); renderResults();
    });
    document.getElementById("cat-show-conditions").addEventListener("change", function (ev) {
      var c = cat();
      c.showConditions = ev.target.checked; window.ZZZApp.save(); renderResults();
    });
    var c = cat();

    document.getElementById("cat-query").value = c.query || "";
    var ref = document.getElementById("cat-refinement");
    if (ref) ref.value = String(c.refinement || 1);
    document.getElementById("cat-show-excluded").checked = !!c.showExcluded;
    document.getElementById("cat-show-conditions").checked = !!c.showConditions;
  }

  return { render: render, bind: bind, classifyReverse: classifyReverse, reverseGroups: reverseGroups };
})();
