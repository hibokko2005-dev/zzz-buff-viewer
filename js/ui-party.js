
window.ZZZParty = (function () {
  "use strict";
  var DS = window.ZZZDataStore, L = window.ZZZLogic, UI = window.ZZZUI;
  var esc = UI.esc;

  function state() { return window.ZZZApp.state; }
  function update() { window.ZZZApp.update(); }
  function saveOnly() { window.ZZZApp.save(); }
  function partyOptions(s) {
    var conditions = s.combatConditions || {};
    return { manualEffects: s.manualEffects, abilityOverrides: s.abilityOverrides || {},
      combatConditions: conditions, openingStats: conditions.openingStats, activationStats: conditions.activationStats };
  }

  function memberEffectsCtx(member) {
    return {
      refinement: member ? member.refinement : 1,
      skillLevel: member ? L.memberSkillLevel(member) : 12,
      coreSkill: member ? member.coreSkill : 7
    };
  }

  function clearMemberReferences(index) {
    var s = state();
    var previousAgent = s.party[index]?.agent;
    if (s.damageSelections[previousAgent]?.key === L.SILVER_STAR_ATTACK_KEY) delete s.damageSelections[previousAgent];
    if (attackSelections.get(previousAgent)?.key === L.SILVER_STAR_ATTACK_KEY) attackSelections.delete(previousAgent);
    if (previousAgent === "0号・アンビー") {
      Object.keys(s.damageSelections).forEach(function (agent) {
        if (s.damageSelections[agent]?.key === L.SILVER_STAR_ATTACK_KEY) delete s.damageSelections[agent];
      });
      attackSelections.forEach(function (selection, agent) {
        if (selection.key === L.SILVER_STAR_ATTACK_KEY) attackSelections.delete(agent);
      });
    }
    var conditions = s.combatConditions;
    var memberIndex = Number(index);
    Object.keys(s.instances).forEach(function (id) {
      if (id.startsWith(index + ":")) delete s.instances[id];
    });
    s.manualEffects.forEach(function (effect) {
      if (effect.targetMemberIndex != null && Number(effect.targetMemberIndex) === memberIndex) {
        effect.targetMemberIndex = null;
      }
    });
    if (conditions?.activeMember === memberIndex) conditions.activeMember = null;
    Object.keys(conditions?.stateHolders || {}).forEach(function (name) {
      var holders = conditions.stateHolders[name];
      if (holders.includes(memberIndex)) {
        conditions.stateHolders[name] = holders.filter(function (holder) { return holder !== memberIndex; });
      }
    });
    if (conditions?.openingStats) delete conditions.openingStats[index];
    if (conditions?.activationStats) delete conditions.activationStats[index];
    if (conditions?.attackPositions) delete conditions.attackPositions[index];
    var selectedTargets = conditions?.selectedTargets || {};
    Object.keys(selectedTargets).forEach(function (id) {
      if (id.startsWith(index + ":") || selectedTargets[id] === Number(index)) delete selectedTargets[id];
    });
  }

  function setInstanceState(instanceId, patch) {
    var s = state();
    var cur = s.instances[instanceId] || {};
    Object.keys(patch).forEach(function (k) { cur[k] = patch[k]; });
    s.instances[instanceId] = cur;
  }


  function rankButtons(index, caption, field, prefix, first, last, selected, disabled) {
    var html = '<fieldset class="rank-field"' + (disabled ? ' disabled' : '') +
      '><legend>' + caption + '</legend><div class="seg rank-buttons">';
    for (var rank = first; rank <= last; rank++) {
      html += '<button type="button" class="btn btn-small" data-member="' + index +
        '" data-rank-field="' + field + '" aria-label="' + caption + ' ' + prefix + rank +
        '" value="' + rank + '" aria-pressed="' + (rank === selected) +
        '">' + prefix + rank + '</button>';
    }
    return html + '</div></fieldset>';
  }

  function setMemberEngine(index, engine) {
    var s = state();
    var member = s.party[index];
    if (member.engine === engine) return;
    DS.effectsByOwner(member.engine).concat(DS.effectsByOwner(engine)).forEach(function (effect) {
      var id = index + ":" + effect.effect_id;
      delete s.instances[id];
      if (s.combatConditions?.selectedTargets) delete s.combatConditions.selectedTargets[id];
    });
    member.engine = engine;
  }

  function renderMemberEditors() {
    var wrap = document.getElementById("member-editors");
    var settings = document.getElementById("party-member-settings");
    var opened = new Set(Array.from(settings.querySelectorAll("details[open]"), function (el) {
      return el.getAttribute("data-member-options");
    }));
    var html = "", settingsHtml = "";
    state().party.forEach(function (m, i) {
      html += '<section class="member-card">';
      html += '<div class="member-head"><h3>メンバー ' + (i + 1) + "</h3>" +
        '<button type="button" class="btn btn-small" data-clear-member="' + i + '">クリア</button></div>';

      html += '<label class="fld"><span>エージェント（検索可）</span>' +
        '<input type="text" list="dl-agents" placeholder="エージェント名を入力" value="' +
        esc(m.agent) + '" data-member="' + i + '" data-field="agent"></label>';
      html += rankButtons(i, "心象映画", "mindscape", "M", 0, 6, m.mindscape, !m.agent);
      html += '<label class="fld"><span>音動機（名前・対応エージェントで検索）</span>' +
        '<input type="text" list="dl-engines" placeholder="音動機名を入力" value="' +
        esc(m.engine ? DS.engineLabel(m.engine) : "") + '" data-member="' + i + '" data-field="engine"></label>';
      if (m.agent) {
        var motif = DS.engineMotif(m.agent);
        var equipped = !!motif && m.engine === motif;
        html += '<div class="motif-control"><button type="button" class="btn btn-small" data-equip-motif="' +
          i + '"' + (!motif || equipped ? ' disabled' : '') + '>' +
          (equipped ? 'モチーフ装備中' : 'モチーフ装備') + '</button> <span class="cond-note">' +
          (motif ? esc(DS.displayName("w_engine", motif)) : '候補なし・未登録、または一意に確認できないため装備不可') +
          '</span></div>';
      }
      html += rankButtons(i, "改造段階", "refinement", "W", 1, 5, m.refinement, !m.engine);

      var totalPieces = (m.discs || []).reduce(function (s, d) { return s + (Number(d.count) || 0); }, 0);
      html += '<div class="disc-area"><span class="fld-label">ドライバディスク（最大3セット・合計6枚まで。同一セットの重複は統合）</span>';
      (m.discs || []).forEach(function (d, di) {
        html += '<div class="disc-row">' +
          '<input type="text" list="dl-discs" placeholder="セット名を入力" value="' + esc(d.set ? DS.displayName("disc", d.set) : "") +
          '" data-member="' + i + '" data-disc="' + di + '" data-field="disc-set">' +
          '<select data-member="' + i + '" data-disc="' + di + '" data-field="disc-count">' +
          '<option value="2"' + (d.count === 2 ? " selected" : "") + '>2枚</option>' +
          '<option value="4"' + (d.count === 4 ? " selected" : "") + '>4枚</option></select>' +
          '<button type="button" class="btn btn-small" data-remove-disc="' + i + ":" + di + '">外す</button></div>';
      });
      if ((m.discs || []).length < 3 && totalPieces < 6) {
        html += '<button type="button" class="btn btn-small" data-add-disc="' + i + '">＋ セットを追加</button>';
      }
      html += '<p class="cond-note">現在の合計: ' + totalPieces + ' 枚</p>';
      html += "</div></section>";
      if (!m.agent) return;
      settingsHtml += '<details class="member-options" data-member-options="' + i +
        '"' + (opened.has(String(i)) ? ' open' : '') + '><summary>' + esc(m.agent) + 'のスキル・覚醒</summary>';
      const autoLevel = L.memberSkillLevel({ mindscape: m.mindscape });
      settingsHtml += '<label class="fld"><span>スキルレベル</span>' +
        '<select data-member="' + i + '" data-field="skillLevel">' +
        '<option value="auto">自動（Lv.' + autoLevel + '）</option>' +
        Array.from({ length: 16 }, function (_, index) {
          const level = index + 1;
          return '<option value="' + level + '"' + (m.skillLevel === level ? ' selected' : '') +
            '>手動 Lv.' + level + '</option>';
        }).join("") + '</select></label>';
      settingsHtml += '<label class="fld"><span>コアスキル段階（1〜7）</span>' +
        '<input type="number" min="1" max="7" value="' + m.coreSkill +
        '" data-member="' + i + '" data-field="coreSkill"></label>';




      var dbNow = DS.getDB();
      var hasPotentialAbility = !!(dbNow && m.agent && (dbNow.additional_abilities || [])
        .some(function (a) {
          return a.owner === m.agent && a.potential_elements && a.potential_elements.length;
        }));
      var hasPotentialEffects = !!(dbNow && m.agent && (dbNow.effects || [])
        .some(function (e) {
          return e.owner === m.agent && e.source_type === "ポテンシャル覚醒";
        }));
      var hasPotentialStageEffects = !!(dbNow && m.agent && (dbNow.effects || [])
        .some(function (e) {
          return e.owner === m.agent && e.level_type === "potential_stage";
        }));
      var hasPotentialAttack = L.hasPotentialAbloom(m.agent);
      if (hasPotentialAbility || hasPotentialEffects || hasPotentialStageEffects || hasPotentialAttack) {
        settingsHtml += '<label class="fld"><span>ポテンシャル解放</span>' +
          '<select data-member="' + i + '" data-field="potential">' +
          '<option value=""' + (!m.potential ? " selected" : "") + ">未設定</option>" +
          '<option value="released"' + (m.potential === "released" ? " selected" : "") + ">解放済み</option>" +
          '<option value="not_released"' + (m.potential === "not_released" ? " selected" : "") + ">未解放</option>" +
          "</select></label>";
        if (m.potential === "released" && (hasPotentialStageEffects || hasPotentialAttack)) {
          settingsHtml += '<label class="fld"><span>ポテンシャル解放段階</span>' +
            '<select data-member="' + i + '" data-field="potentialStage">' +
            '<option value=""' + (m.potentialStage == null ? " selected" : "") + ">未設定</option>";
          for (var ps = 1; ps <= 6; ps++) {
            settingsHtml += '<option value="' + ps + '"' + (m.potentialStage === ps ? " selected" : "") + ">Lv." + ps + "</option>";
          }
          settingsHtml += "</select></label>";
        }
      }

      settingsHtml += "</details>";
    });
    wrap.innerHTML = html;
    settings.innerHTML = settingsHtml;
  }


  function renderPartyManager() {
    var sel = document.getElementById("pm-list");
    if (!sel) return;
    var names = window.ZZZApp.listPartyNames();
    var cur = sel.value;
    sel.innerHTML = names.length
      ? names.map(function (n) {
          return '<option value="' + esc(n) + '"' + (n === cur ? " selected" : "") + ">" + esc(n) + "</option>";
        }).join("")
      : '<option value="">（保存済みの編成なし）</option>';
  }

  function bindPartyManager() {
    var saveBtn = document.getElementById("pm-save");
    if (!saveBtn) return;
    saveBtn.addEventListener("click", function () {
      var name = document.getElementById("pm-name").value.trim();
      if (!name) { window.ZZZApp.showNotice("編成名を入力してください。"); return; }
      if (window.ZZZApp.listPartyNames().includes(name) && !window.confirm("同名の保存編成を上書きしますか？")) return;
      if (!window.ZZZApp.saveParty(name)) return;
      renderPartyManager();
      document.getElementById("pm-list").value = name;
      window.ZZZApp.showNotice("編成「" + name + "」を保存しました。");
    });
    document.getElementById("pm-load").addEventListener("click", function () {
      var name = document.getElementById("pm-list").value;
      if (name && window.ZZZApp.loadParty(name)) {
        window.ZZZApp.showNotice("編成「" + name + "」を読み込みました。");
      }
    });
    document.getElementById("pm-delete").addEventListener("click", function () {
      var name = document.getElementById("pm-list").value;
      if (name && window.confirm("保存編成を削除しますか？") && window.ZZZApp.deleteParty(name)) {
        renderPartyManager();
        window.ZZZApp.showNotice("編成「" + name + "」を削除しました。");
      }
    });
    document.getElementById("pm-export").addEventListener("click", function () {
      var blob = new Blob([window.ZZZApp.exportJSON()], { type: "application/json" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "zzz-party.json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      window.ZZZApp.showNotice("現在の編成を JSON でエクスポートしました。");
    });
    var fileInput = document.getElementById("pm-import");
    fileInput.addEventListener("change", function () {
      var f = fileInput.files && fileInput.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        var res = window.ZZZApp.importJSON(String(reader.result || ""), true);
        if (!res.cancelled && (!res.ok || res.saved)) {
          window.ZZZApp.showNotice(res.ok ? "JSON から編成を読み込みました。" : "インポート失敗: " + res.error);
        }
        fileInput.value = "";
      };
      reader.onerror = function () {
        window.ZZZApp.showNotice("JSONファイルを読み取れませんでした。");
        fileInput.value = "";
      };
      reader.readAsText(f);
    });
  }


  function renderConditionPanel(instances, conditionDefs) {
    instances = instances.filter(function (it) { return !L.hrEvidence(it.effect.effect_id); });
    var wrap = document.getElementById("condition-panel");
    var s = state();
    var html = '<h3>戦闘条件設定</h3>';


    var abilitySeen = {};
    var abilityItems = [];
    instances.forEach(function (it) {
      if (!it.ability) return;
      var key = L.abilityKey(it.effect.owner, it.effect.source_name);
      if (abilitySeen[key]) return;
      abilitySeen[key] = true;
      if (it.ability.verdict.verdict === "unknown") abilityItems.push({ key: key, it: it });
    });
    if (abilityItems.length) {
      html += '<h4>追加能力の発動状況（編成条件の自動判定）</h4><div class="toggle-list">';
      abilityItems.forEach(function (ai) {
        var it = ai.it;
        var verdict = it.ability.verdict.verdict;
        var label = verdict === "active" ? "発動" : verdict === "inactive" ? "未発動" : "判定不能";
        var badgeCls = verdict === "active" ? "badge-always" : verdict === "inactive" ? "badge-cond" : "badge-unknown-cond";
        html += '<div class="toggle-item"><span class="badge ' + badgeCls + '">' + label + "</span> " +
          esc(it.effect.owner) + " / " + esc(it.effect.source_name || "追加能力") +
          ' <span class="toggle-owner">（メンバー' + (it.memberIndex + 1) + "）</span>";
        if (verdict === "unknown") {
          var ovr = (s.abilityOverrides || {})[ai.key] || "";
          html += ' <span class="seg" role="group" aria-label="手動設定">' +
            '<label class="seg-item"><input type="radio" name="ab-' + esc(ai.key) + '" value="" data-ability-override="' +
            esc(ai.key) + '"' + (ovr === "" ? " checked" : "") + "> 自動（未設定）</label>" +
            '<label class="seg-item"><input type="radio" name="ab-' + esc(ai.key) + '" value="on" data-ability-override="' +
            esc(ai.key) + '"' + (ovr === "on" ? " checked" : "") + "> 手動で発動</label>" +
            '<label class="seg-item"><input type="radio" name="ab-' + esc(ai.key) + '" value="off" data-ability-override="' +
            esc(ai.key) + '"' + (ovr === "off" ? " checked" : "") + "> 手動で未発動</label></span>" +
            ' <span class="cond-note">判定不能のため手動設定できます（手動設定であることは内部に記録されます）</span>';
        }
        html += "</div>";
      });
      html += "</div>";
    }






    var togglables = instances.filter(function (it) {
      if (L.activationClass(it.effect) === "additional") {
        return !!(it.ability && it.ability.released === true) &&
          L.combatActivationClass(it.effect) !== "always";
      }
      return L.activationKind(it.effect) !== "always";
    });
    if (togglables.length) {
      html += '<h4>条件付き効果の状態（有効 / 無効 / 未設定）</h4>' +
        '<div class="bulk-row">' +
        '<button type="button" class="btn btn-small" id="bulk-on">条件付き効果を一括ON</button>' +
        '<button type="button" class="btn btn-small" id="bulk-off">条件付き効果を一括OFF</button></div>' +
        '<div class="toggle-list">';
      togglables.forEach(function (it) {
        var e = it.effect;
        var act = it.state.activation;
        html += '<div class="toggle-item"><span class="seg" role="group" aria-label="' + esc(UI.effectLabel(e)) + 'の状態">';
        ["on", "off", "unset"].forEach(function (v) {
          var label = v === "on" ? "有効" : v === "off" ? "無効" : "未設定";
          html += '<label class="seg-item"><input type="radio" name="act-' + esc(it.instanceId) +
            '" value="' + v + '" data-instance-activation="' + esc(it.instanceId) + '"' +
            (act === v ? " checked" : "") + "> " + label + "</label>";
        });
        html += "</span> " + esc(UI.effectLabel(e)) +
          ' <span class="toggle-owner">（メンバー' + (it.memberIndex + 1) + " / " + esc(UI.ownerDisplayName(e)) + "）</span>" +
          (it.ability ? ' <span class="badge badge-cond">追加能力（解放済み）</span>' : "") +
          (L.activationKind(e) === "unknown" && !it.ability ? ' <span class="badge badge-unknown-cond">発動条件不明</span>' : "") +
          "</div>";
      });
      html += "</div>";
    }




    var cc = s.combatConditions || { activeMember: null, stateHolders: {}, selectedTargets: {} };
    var filledMembers = [];
    s.party.forEach(function (m, i) { if (m && m.agent) filledMembers.push(i); });
    var needActive = instances.some(function (it) {
      var ti = L.resolveTarget(it.effect);
      return it.effect.effect_id === "ZAM-7" || ti.activeOnly || ti.type === "active_member" || ti.type === "self_and_active_member";
    });
    var condLabels = [];
    var selInstances = [];
    instances.forEach(function (it) {
      var ti = L.resolveTarget(it.effect);
      if (ti.type === "filtered_members") {
        var states = ti.conditionsAll.length ? ti.conditionsAll : [ti.condition];
        states.forEach(function (name) {
          if (name && !condLabels.includes(name)) condLabels.push(name);
        });
      }
      var controlledStates = ["OR-003", "OR-005", "OR-007"].includes(ti.effectId) ? ["フォーカス"] :
        ["SE-3", "SE-4", "SE-5"].includes(ti.effectId) ? ["対攻状態"] : [];
      controlledStates.forEach(function (name) {
        if (!condLabels.includes(name)) condLabels.push(name);
      });
      var sourceState = it.effect.reference_multiplier_state;
      if (L.isValid(sourceState) && !condLabels.includes(sourceState)) condLabels.push(sourceState);
      if (ti.type === "selected_member" ||
          (ti.type === "self_and_selected_member" && !L.isValid(it.effect.modified_effect_id))) selInstances.push(it);
    });
    var needBreak = instances.some(function (it) {
      return L.isValid(it.effect.enemy_break_condition) || it.effect.broken_satisfies_attack_position === "true";
    });
    var positionMembers = [...new Set(instances.filter(function (it) {
      return L.isValid(it.effect.attack_position_required);
    }).map(function (it) { return it.memberIndex; }))];
    if ((needActive || condLabels.length || selInstances.length || needBreak || positionMembers.length) && filledMembers.length) {
      html += '<h4>戦闘条件の簡易設定（出場メンバー・状態所持者・指定メンバー）</h4>';
      if (needBreak) {
        html += '<label class="fld"><span>敵のブレイク状態</span><select data-cc-break>' +
          [["", "未設定"], ["broken", "ブレイク中"], ["not_broken", "通常"]].map(function (option) {
            return '<option value="' + option[0] + '"' + ((cc.enemyBreakState || "") === option[0] ? " selected" : "") + '>' + option[1] + '</option>';
          }).join("") + '</select></label>';
      }
      positionMembers.forEach(function (i) {
        var current = cc.attackPositions?.[i] || "";
        html += '<label class="fld"><span>' + esc(s.party[i].agent) + 'の攻撃方向</span>' +
          '<select data-cc-position="' + i + '">' +
          [["", "未設定"], ["front", "正面"], ["rear", "背後"]].map(function (option) {
            return '<option value="' + option[0] + '"' + (current === option[0] ? " selected" : "") + '>' + option[1] + '</option>';
          }).join("") + '</select></label>';
      });
      if (needActive) {
        html += '<label class="fld"><span>出場メンバー（出場中メンバー限定の効果に使用）</span>' +
          '<select data-cc-active>' +
          '<option value=""' + (cc.activeMember == null ? " selected" : "") + ">未設定</option>";
        filledMembers.forEach(function (i) {
          html += '<option value="' + i + '"' + (cc.activeMember === i ? " selected" : "") + ">" +
            "メンバー" + (i + 1) + "：" + esc(s.party[i].agent) + "</option>";
        });
        html += "</select></label>";
      }
      condLabels.forEach(function (label) {
        var holders = (cc.stateHolders || {})[label] || [];
        html += '<div class="fld"><span class="fld-label">状態「' + esc(label) + '」の所持者</span>';
        filledMembers.forEach(function (i) {
          html += '<label class="seg-item"><input type="checkbox" data-cc-holder="' + esc(label) +
            '" data-member-idx="' + i + '"' + (holders.indexOf(i) >= 0 ? " checked" : "") + "> " +
            "メンバー" + (i + 1) + "：" + esc(s.party[i].agent) + "</label>";
        });
        html += "</div>";
      });
      selInstances.forEach(function (it) {
        var cur = (cc.selectedTargets || {})[it.instanceId];
        var incoming = L.resolveTarget(it.effect).type === "self_and_selected_member";
        var transfer = ["SK-1", "SK-2", "WE-SPE-2"].includes(it.effect.effect_id);
        var caption = transfer ? "現在の受益者（引継ぎ前は発動者）：" :
          incoming ? "付与時に支援等で入場した味方：" : "指定メンバー：";
        html += '<label class="fld"><span>' + caption + esc(it.effect.effect_name || it.effect.source_name) +
          '（メンバー' + (it.memberIndex + 1) + " / " + esc(UI.ownerDisplayName(it.effect)) + '）</span>' +
          '<select data-cc-selected="' + esc(it.instanceId) + '">' +
          '<option value=""' + (cur == null ? " selected" : "") + ">未設定</option>";
        filledMembers.forEach(function (i) {
          if (incoming && i === it.memberIndex) return;
          html += '<option value="' + i + '"' + (cur === i ? " selected" : "") + ">" +
            "メンバー" + (i + 1) + "：" + esc(s.party[i].agent) + "</option>";
        });
        html += "</select></label>";
      });
      html += '<p class="cond-note">設定した項目だけが適用先の確定に使われます。未設定の状態は推測で補完しません。</p>';
    }


    if (conditionDefs.length) {
      html += '<h4>特殊状態・リソース（選択中エージェントの定義）</h4><div class="toggle-list">';
      conditionDefs.forEach(function (e) {
        var on = s.specialStates[e.effect_id] !== false;
        html += '<label class="toggle-item"><input type="checkbox" data-special-toggle="' +
          esc(e.effect_id) + '"' + (on ? " checked" : "") + "> " +
          esc(UI.effectLabel(e)) + ' <span class="toggle-owner">（' + esc(e.owner) + " / " +
          esc(L.isValid(e.source_type) ? e.source_type : "-") + "）</span></label>";
      });
      html += "</div><p class='cond-note'>特殊状態は定義の ON/OFF 管理用です。各バフの発動条件は効果カードの「発動条件」で確認してください。</p>";
    }

    instances.filter(function (item) {
      var effect = item.effect;
      return effect.value_type === "fixed" && effect.opening_stat_context === "activation" &&
        effect.opening_stat_key === "critRateRatio" && L.isNum(effect.opening_stat_threshold);
    }).forEach(function (item) {
      var rate = cc.activationStats?.[item.memberIndex]?.critRateRatio;
      html += '<label class="fld"><span>' + esc(s.party[item.memberIndex].agent + "の発動時会心率（%）") +
        '</span><input type="number" min="0" step="any" data-reference-field="critRateRatio"' +
        ' data-reference-context="activationStats" data-reference-member="' + item.memberIndex +
        '" value="' + esc(rate == null ? "" : rate * 100) + '" placeholder="未入力"></label>';
    });

    var referenceEffects = instances.filter(function (it) {
      return L.isValid(it.effect.reference_stat);
    });
    if (referenceEffects.length) {
      html += '<h4>参照型効果の調整</h4>';
      referenceEffects.forEach(function (it) {
        var id = esc(it.instanceId), mode = it.state.refMode;
        var manual = mode === "manual";
        var effect = it.effect;
        var field = effect.opening_stat_key;
        var unavailableMax = ["F-3", "R-1-BASE-COMPARISON"].includes(effect.effect_id);
        var secondsMax = effect.whole_seconds_input_max;
        var context = effect.opening_stat_context === "activation" ? "activationStats" : "openingStats";
        var input = cc[context]?.[it.memberIndex]?.[field];
        var ratioInput = /Ratio$/.test(field);
        var inputLabel = (effect.reference_timing === "未確認" ? "比較用の" :
          context === "activationStats" ? "発動時の" : "開幕の") + effect.reference_stat +
          (ratioInput ? "（%）" : field === "energyRegenPtPerSecond" ? "（Pt/秒）" : "（Pt）");
        if (L.isNum(secondsMax)) {
          html += '<fieldset><legend>' + esc(UI.effectLabel(effect)) + '</legend>' +
            '<label class="fld"><span>' + esc(effect.reference_stat) + '（整数秒）</span>' +
            '<input type="number" min="1" max="' + secondsMax + '" step="1"' +
            ' data-reference-field="' + esc(field) + '" data-reference-context="' + context +
            '" data-reference-member="' + it.memberIndex + '" value="' + esc(input ?? "") +
            '" placeholder="未指定"></label></fieldset>';
          return;
        }
        html += '<fieldset><legend>' + esc(s.party[it.memberIndex].agent + "　" + UI.effectLabel(effect)) + '</legend>' +
          '<label>効果量 <select data-ref-mode="' + id + '">' +
          '<option value="max"' + (mode === "max" ? " selected" : "") + '>' +
          (unavailableMax ? "未指定（最大値仮定なし）" : "最大値") + '</option>' +
          '<option value="manual"' + (manual ? " selected" : "") + '>手動指定</option>' +
          (field || mode === "calc" ? '<option value="calc"' + (mode === "calc" ? " selected" : "") + '>参照実値</option>' : "") +
          '</select></label>' +
          (manual ? ' <label>値 <input type="number" step="any" data-ref-value="' + id +
            '" value="' + esc(it.state.refValue) + '"></label> <label>単位 <input type="text" data-ref-unit="' +
            id + '" value="' + esc(it.state.refUnit) + '" placeholder="ratio / Pt"></label>' : "") +
          (mode === "calc" && field ? '<label class="fld"><span>' + esc(inputLabel) + '</span><input type="number" min="0" step="any"' +
            ' data-reference-field="' + esc(field) + '" data-reference-context="' + context + '" data-reference-member="' + it.memberIndex +
            '" value="' + esc(input == null ? "" : ratioInput ? input * 100 : input) + '" placeholder="未入力"></label>' : "") +
          '</fieldset>';
      });
    }



    var lvInstances = instances.filter(function (it) {
      return L.isValid(it.effect.level_type) && it.effect.level_type === "agent_level";
    });
    if (lvInstances.length) {
      var lvMembers = {};
      lvInstances.forEach(function (it) { lvMembers[it.memberIndex] = true; });
      html += '<h4>キャラクターレベル（レベル依存バフ用）</h4>' +
        '<p class="cond-note">キャラクターレベルで効果量が変わるバフがあるメンバーにだけ表示します。未入力の場合はそのバフを未確定として扱います。</p>' +
        '<div class="cond-grid">';
      Object.keys(lvMembers).forEach(function (k) {
        var mi = Number(k);
        var mv = s.party[mi] ? s.party[mi].agentLevel : null;
        html += '<label class="fld"><span>メンバー' + (mi + 1) + "：" +
          esc((s.party[mi] && s.party[mi].agent) || "") +
          '</span><input type="number" min="1" max="60" step="1" value="' +
          (mv == null ? "" : mv) + '" data-agent-level="' + mi +
          '" placeholder="レベル（1〜60）"></label>';
      });
      html += "</div>";
    }



    var catOptions = "";
    var dbForCats = DS.getDB();
    if (dbForCats) {
      var catSeen = {};
      dbForCats.effects.forEach(function (e) {
        if (L.isValid(e.calculation_category) && !catSeen[e.calculation_category]) {
          catSeen[e.calculation_category] = L.isValid(e.aggregation_rule) ? e.aggregation_rule : "";
        }
      });
      catOptions = Object.keys(catSeen).sort(function (a, b) {
        var la = L.aggregationCategoryLabel(a), lb = L.aggregationCategoryLabel(b);
        return la < lb ? -1 : la > lb ? 1 : 0;
      }).map(function (c) {
        return '<option value="' + esc(c) + '" data-rule="' + esc(catSeen[c]) + '">' +
          esc(L.aggregationCategoryLabel(c)) + "（" + esc(c) + "）</option>";
      }).join("");
    }
    var memberOptions = "";
    s.party.forEach(function (m, i) {
      if (m && m.agent) {
        memberOptions += '<option value="' + i + '">メンバー' + (i + 1) + "：" +
          esc(m.agent) + "</option>";
      }
    });
    html += '<h4>外部バフ・デバフの手動追加</h4>' +
      '<div class="manual-form">' +
      '<input type="text" id="mf-name" placeholder="名前">' +
      '<input type="text" id="mf-stat" placeholder="対象ステータス（例：攻撃力）">' +
      '<input type="number" step="any" id="mf-value" placeholder="値">' +
      '<input type="text" id="mf-unit" placeholder="単位（ratio / Pt / 秒）" list="dl-units">' +
      '<select id="mf-target">' +
      '<option value="">対象（未選択＝対象不明）</option>' +
      '<option value="self">自身</option>' +
      '<option value="all_members">メンバー全員</option>' +
      '<option value="other_members">他のメンバー</option>' +
      '<option value="enemy">敵</option>' +
      '<option value="selected_member">指定メンバー</option>' +
      '<option value="active_member">出場メンバー</option>' +
      '<option value="filtered_members">条件付きメンバー</option>' +
      "</select>" +
      '<select id="mf-member" hidden>' +
      '<option value="">指定メンバー（未選択）</option>' + memberOptions +
      "</select>" +
      '<select id="mf-category">' +
      '<option value="">計算区分（未選択＝ステータスから導出）</option>' + catOptions +
      "</select>" +
      '<input type="text" id="mf-scope" placeholder="適用範囲（任意。例：強化特殊スキル）" list="dl-scopes">' +
      '<button type="button" class="btn" id="mf-add">追加</button>' +
      '<button type="button" class="btn" id="mf-cancel-edit" hidden>編集をキャンセル</button></div>' +
      '<p class="cond-note">割合は「20」と「%」、固定値は数値と「Pt」を入力します。適用対象を指定してください。範囲を指定した効果は別に集計します。</p>';

    var stackControls = instances.filter(function (item) {
      return L.isNum(item.effect.max_stacks) && item.effect.max_stacks > 0;
    }).map(function (item) {
      return '<label class="fld"><span>' + esc(s.party[item.memberIndex]?.agent + "・" + UI.effectLabel(item.effect)) +
        '（最大' + item.effect.max_stacks + '重）</span><input type="number" min="0" max="' +
        item.effect.max_stacks + '" value="' + esc(item.state.stacks) + '" data-stack-for="' +
        esc(item.instanceId) + '"></label>';
    });
    if (stackControls.length) html += '<fieldset><legend>重数の調整</legend>' + stackControls.join("") + '</fieldset>';
    if (s.manualEffects.length) html += '<ul class="manual-effects">' + s.manualEffects.map(function (effect) {
      return '<li>' + esc(effect.name) + ' <button type="button" class="btn btn-small" data-edit-manual="' +
        esc(effect.id) + '">編集</button> <button type="button" class="btn btn-small" data-delete-manual="' +
        esc(effect.id) + '">削除</button></li>';
    }).join("") + '</ul>';
    wrap.innerHTML = html;
    bindConditionPanel(instances);
  }

  var editingManualId = null;
  function fillManualForm(m) {
    document.getElementById("mf-name").value = m.name || "";
    document.getElementById("mf-stat").value = m.targetStat || "";

    document.getElementById("mf-value").value = m.value == null ? ""
      : ((m.unit === "ratio" || m.unit === "%") && !isNaN(Number(m.value))
          ? L.ratioToPercent(Number(m.value)) : m.value);
    document.getElementById("mf-unit").value = m.unit || "";
    document.getElementById("mf-target").value = m.targetType || "";
    var catEl = document.getElementById("mf-category");
    if (catEl) catEl.value = m.calculationCategory || "";
    var scopeEl = document.getElementById("mf-scope");
    if (scopeEl) scopeEl.value = m.damageScope || "";
    var memEl = document.getElementById("mf-member");
    if (memEl) {
      memEl.value = m.targetMemberIndex == null ? "" : String(m.targetMemberIndex);
      memEl.hidden = m.targetType !== "selected_member";
    }
    document.getElementById("mf-add").textContent = "更新";
    document.getElementById("mf-cancel-edit").hidden = false;
  }
  function resetManualForm() {
    editingManualId = null;
    ["mf-name", "mf-stat", "mf-value", "mf-unit", "mf-target", "mf-category", "mf-member", "mf-scope"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.value = "";
    });
    var memEl2 = document.getElementById("mf-member");
    if (memEl2) memEl2.hidden = true;
    var add = document.getElementById("mf-add");
    if (add) add.textContent = "追加";
    var cancel = document.getElementById("mf-cancel-edit");
    if (cancel) cancel.hidden = true;
  }

  function bindConditionPanel(instances) {
    var s = state();
    instances = instances.filter(function (it) { return !L.hrEvidence(it.effect.effect_id); });
    var wrap = document.getElementById("condition-panel");
    wrap.querySelectorAll("[data-stack-for]").forEach(function (el) {
      el.addEventListener("change", function () {
        var v = el.value === "" ? Number(el.max) : Number(el.value);
        setInstanceState(el.getAttribute("data-stack-for"), { stacks: Math.max(0, Math.min(Number(el.max), Math.trunc(v))) });
        update();
      });
    });
    wrap.querySelectorAll("[data-delete-manual]").forEach(function (el) {
      el.addEventListener("click", function () {
        var id = el.getAttribute("data-delete-manual");
        s.manualEffects = s.manualEffects.filter(function (m) { return m.id !== id; });
        if (editingManualId === id) editingManualId = null;
        update();
      });
    });
    wrap.querySelectorAll("[data-edit-manual]").forEach(function (el) {
      el.addEventListener("click", function () {
        var id = el.getAttribute("data-edit-manual");
        var m = s.manualEffects.filter(function (x) { return x.id === id; })[0];
        if (!m) return;
        editingManualId = id;
        fillManualForm(m);
        var panel = document.getElementById("condition-panel");
        if (panel) { panel.parentElement.open = true; panel.scrollIntoView({ behavior: "smooth", block: "start" }); }
      });
    });

    document.querySelectorAll("[data-reference-field]").forEach(function (el) {
      el.addEventListener("change", function () {
        var context = el.dataset.referenceContext, member = Number(el.dataset.referenceMember);
        var field = el.dataset.referenceField, value = el.valueAsNumber;
        var snapshots = s.combatConditions[context] ||= {};
        var stats = snapshots[member] ||= {};
        if (!Number.isFinite(value) || value < 0) delete stats[field];
        else stats[field] = /Ratio$/.test(field) ? value / 100 : value;
        var focused = document.activeElement === el;
        update();
        if (focused) document.querySelector('[data-reference-field="' + field +
          '"][data-reference-context="' + context + '"][data-reference-member="' +
          member + '"]')?.focus({ preventScroll: true });
      });
    });
    document.querySelectorAll("[data-instance-activation]").forEach(function (el) {
      el.addEventListener("change", function () {
        if (el.checked) {
          setInstanceState(el.getAttribute("data-instance-activation"),
            { activation: el.value, activationOrigin: "manual" });
          update();
        }
      });
    });
    document.querySelectorAll("[data-ability-override]").forEach(function (el) {
      el.addEventListener("change", function () {
        if (!el.checked) return;
        var key = el.getAttribute("data-ability-override");
        if (!s.abilityOverrides) s.abilityOverrides = {};
        if (el.value === "") delete s.abilityOverrides[key];
        else s.abilityOverrides[key] = el.value;
        update();
      });
    });
    var bulkOn = document.getElementById("bulk-on");
    if (bulkOn) bulkOn.addEventListener("click", function () {
      instances.forEach(function (it) {
        if (L.activationClass(it.effect) !== "additional" && L.activationClass(it.effect) !== "exclusive" &&
            L.activationKind(it.effect) === "conditional") {
          setInstanceState(it.instanceId, { activation: "on", activationOrigin: "manual" });
        }
      });
      update();
    });
    var bulkOff = document.getElementById("bulk-off");
    if (bulkOff) bulkOff.addEventListener("click", function () {
      instances.forEach(function (it) {
        if (L.activationClass(it.effect) !== "additional" && L.activationClass(it.effect) !== "exclusive" &&
            L.activationKind(it.effect) === "conditional") {
          setInstanceState(it.instanceId, { activation: "off", activationOrigin: "manual" });
        }
      });
      update();
    });
    var ccBreak = document.querySelector("[data-cc-break]");
    if (ccBreak) ccBreak.addEventListener("change", function () {
      s.combatConditions.enemyBreakState = ccBreak.value || null;
      update();
    });
    document.querySelectorAll("[data-cc-position]").forEach(function (el) {
      el.addEventListener("change", function () {
        var positions = s.combatConditions.attackPositions ||= {};
        if (el.value) positions[el.dataset.ccPosition] = el.value;
        else delete positions[el.dataset.ccPosition];
        update();
      });
    });
    var ccActive = document.querySelector("[data-cc-active]");
    if (ccActive) ccActive.addEventListener("change", function () {
      if (!s.combatConditions) s.combatConditions = { activeMember: null, stateHolders: {}, selectedTargets: {} };
      s.combatConditions.activeMember = ccActive.value === "" ? null : Number(ccActive.value);
      update();
    });
    document.querySelectorAll("[data-cc-holder]").forEach(function (el) {
      el.addEventListener("change", function () {
        if (!s.combatConditions) s.combatConditions = { activeMember: null, stateHolders: {}, selectedTargets: {} };
        if (!s.combatConditions.stateHolders) s.combatConditions.stateHolders = {};
        var label = el.getAttribute("data-cc-holder");
        var idx = Number(el.getAttribute("data-member-idx"));
        var arr = (s.combatConditions.stateHolders[label] || []).slice();
        if (el.checked && arr.indexOf(idx) < 0) arr.push(idx);
        if (!el.checked) arr = arr.filter(function (x) { return x !== idx; });
        s.combatConditions.stateHolders[label] = arr;
        update();
      });
    });
    document.querySelectorAll("[data-cc-selected]").forEach(function (el) {
      el.addEventListener("change", function () {
        if (!s.combatConditions) s.combatConditions = { activeMember: null, stateHolders: {}, selectedTargets: {} };
        if (!s.combatConditions.selectedTargets) s.combatConditions.selectedTargets = {};
        var iid = el.getAttribute("data-cc-selected");
        if (el.value === "") delete s.combatConditions.selectedTargets[iid];
        else s.combatConditions.selectedTargets[iid] = Number(el.value);
        update();
      });
    });
    document.querySelectorAll("[data-special-toggle]").forEach(function (el) {
      el.addEventListener("change", function () {
        s.specialStates[el.getAttribute("data-special-toggle")] = el.checked;
        saveOnly();
      });
    });
    document.querySelectorAll("[data-agent-level]").forEach(function (el) {
      el.addEventListener("change", function () {
        var mi = Number(el.getAttribute("data-agent-level"));
        var v = el.value === "" ? null : Number(el.value);
        if (s.party[mi]) {
          s.party[mi].agentLevel = (v === null || isNaN(v)) ? null : v;
        }
        update();
      });
    });
    var mfTarget = document.getElementById("mf-target");
    var mfMember = document.getElementById("mf-member");
    if (mfTarget && mfMember) {
      mfMember.hidden = mfTarget.value !== "selected_member";
      mfTarget.addEventListener("change", function () {
        mfMember.hidden = mfTarget.value !== "selected_member";
      });
    }
    ["ref-mode", "ref-value", "ref-unit"].forEach(function (key) {
      document.querySelectorAll("[data-" + key + "]").forEach(function (el) {
        el.addEventListener("change", function () {
          var property = { "ref-mode": "refMode", "ref-value": "refValue", "ref-unit": "refUnit" }[key];
          var value = el.value.trim();
          setInstanceState(el.getAttribute("data-" + key), {
            [property]: !value ? null : key === "ref-value" ? Number(value) : value
          });
          update();
        });
      });
    });
    var add = document.getElementById("mf-add");
    if (add) add.addEventListener("click", function () {
      var name = document.getElementById("mf-name").value.trim();
      if (!name) return;
      var unitInput = document.getElementById("mf-unit").value.trim();
      var rawValue = document.getElementById("mf-value").value;
      var data = {
        name: name,
        targetStat: document.getElementById("mf-stat").value.trim(),

        value: (unitInput === "ratio" || unitInput === "%")
          ? L.percentToRatio(rawValue) : rawValue,
        unit: unitInput,

        targetType: document.getElementById("mf-target").value || "",
        target: document.getElementById("mf-target").selectedOptions &&
          document.getElementById("mf-target").selectedOptions[0]
          ? document.getElementById("mf-target").selectedOptions[0].textContent : "",

        calculationCategory: (function () {
          var c = document.getElementById("mf-category");
          return c ? c.value || null : null;
        })(),
        aggregationRule: (function () {
          var c = document.getElementById("mf-category");
          if (!c || !c.value) return null;
          var opt = c.selectedOptions && c.selectedOptions[0];
          return opt && opt.getAttribute("data-rule") ? opt.getAttribute("data-rule") : null;
        })(),
        targetMemberIndex: (function () {
          if (document.getElementById("mf-target").value !== "selected_member") return null;
          var mm = document.getElementById("mf-member");
          return mm && mm.value !== "" ? Number(mm.value) : null;
        })(),

        damageScope: (function () {
          var sc = document.getElementById("mf-scope");
          return sc && sc.value.trim() ? sc.value.trim() : null;
        })()
      };
      if (editingManualId) {
        s.manualEffects = s.manualEffects.map(function (m) {
          return m.id === editingManualId ? Object.assign({}, m, data) : m;
        });
      } else {
        s.manualEffects.push(Object.assign({ id: "manual-" + Date.now() }, data));
      }
      resetManualForm();
      update();
    });
    var cancel = document.getElementById("mf-cancel-edit");
    if (cancel) cancel.addEventListener("click", function () { resetManualForm(); });
  }


  function rowOwnerLabel(row) {
    if (row.manual) return "外部バフ・デバフ（手動）";
    var e = row.effect;
    var parts = [UI.ownerDisplayName(e)];
    if (L.isValid(e.source_type)) parts.push(UI.sourceTypeLabel(e.source_type, e.required_mindscape));
    var name = e.source_type === "ポテンシャル覚醒" ? e.effect_name : e.source_name;
    if (L.isValid(name)) parts.push(name);
    var modifier = row.sourceModifier;
    if (modifier && (modifier.source_type === "ポテンシャル覚醒" ||
        UI.sourceTypeLabel(modifier.source_type, modifier.required_mindscape).startsWith("心象映画"))) {
      parts.push(UI.sourceTypeLabel(modifier.source_type, modifier.required_mindscape));
      var modifierName = modifier.source_type === "ポテンシャル覚醒" ? modifier.effect_name : modifier.source_name;
      if (L.isValid(modifierName)) parts.push(modifierName);
    }
    return parts.join(" / ");
  }

  function registeredSourceLabel(effectId) {
    var effect = DS.getEffect(effectId);
    return effect ? rowOwnerLabel({ effect: effect }).replaceAll(" / ", "・") : "";
  }

  function equipmentLabel(m) {
    var parts = [];
    if (m.engine) parts.push(DS.displayName("w_engine", m.engine) + " W" + (m.refinement || 1));
    (m.discs || []).forEach(function (d) {
      if (d.set) parts.push(DS.displayName("disc", d.set) + "×" + d.count);
    });
    return parts.join(" / ");
  }


  var SHORT_SCOPES = new Map([
    ["通常攻撃:落花・殲滅／通常攻撃:落花・崩墜／終結スキル:機巧ガーデン・開花！", "落花2種・終結"],
    ["通常攻撃:血の誓約・鍛星 3段目／連携スキル:血の誓約・血契共鳴／終結スキル:血の誓約・千の鍛撃", "鍛星3段目・連携・終結"],
    ["強化特殊スキル：澄心境・飛光／終結スキル：慧剣よ天を開け", "指定の強化特殊・終結"],
    ["通常攻撃：スパークルキャンディー／スパークルキャンディー・極", "スパークルキャンディー2種"],
    ["支援突撃：ミックスキャンディーシュート／クッキーどぞ！", "指定の支援突撃2種"],
    ["通常攻撃:高圧ネイルガン／ダッシュ攻撃:抜き打ち検査", "高圧ネイルガン・抜き打ち検査"],
    ["通常攻撃：スターライト、フルスロットル！／終結スキル：スターライトキック！", "指定の通常攻撃・終結"],
    ["スターライト、フルスロットル！／ウィリー・ビリー・アッパー／スターライトキック！", "指定のスターライト技3種"],
    ["鋭撃ダメージ／特殊スキル:血の誓約・斬金断鉄／特殊スキル:血の誓約・葬血強襲", "鋭撃・血の誓約の特殊技2種"],
    ["玄墨陣法/青溟爆震/強化特殊スキル/支援突撃/連携スキル/終結スキル", "玄墨陣法・青溟爆震・強化特殊・支援突撃・連携・終結"],
    ["フレイム・ブレンド・ヒートシェイキング2種・エンバーによる炎属性蓄積", "指定5技の炎蓄積"],
    ["戦慄状態の敵への獅子の遠吠え・同怒／山崩・同怒／傾山／山嵐", "戦慄中の敵への指定4技"],
    ["連携スキル・終結スキル・強化特殊スキル・通常攻撃：スターライト、フルスロットル！", "連携・終結・強化特殊・フルスロットル"],
    ["特殊スキル：おべんとフーフー／強化特殊スキル：ハエたたきの発動中", "おべんと・ハエたたき中"],
    ["適用範囲不明", "範囲未確認"], ["（適用範囲不明）", "範囲未確認"]
  ]);

  function survivalStat(category, stat, target) {
    if (target === "enemy") return "";
    if (/^shield(?::|$)|^heal:(?:HP|回復)/.test(category || "") ||
        /^(?:HP(?:持続)?回復|回復量|被ダメージ|シールド|中断(?:耐性|レベル)|ダメージ軽減|無敵|致死)/.test(stat || "")) return "survival";
    if (/^hp_(?:pct|flat)$/.test(category || "") || /^(?:最大HP|HP上限|HP)$/.test(stat || "")) return "hp";
    if (/^def_(?:pct|flat)$/.test(category || "") || stat === "防御力") return "def";
    return "";
  }

  function contribution(item, entry, party, scope, recipient) {
    var actor = party[entry?.memberIndex]?.agent;
    var source = entry?.source;
    var name = item.effect_name;
    var origin = entry?.via === "engine" ? DS.displayName("w_engine", entry.owner) :
      entry?.via === "disc" ? DS.displayName("disc", entry.owner) + "・" + name : source?.source_name;
    if (source?.source_type === "ポテンシャル覚醒") origin = name;
    var type = entry?.via === "disc" ? null : UI.sourceTypeLabel(source?.source_type, source?.required_mindscape);
    var modifier = UI.sourceTypeLabel(source?.modification_type, source?.modification_required_mindscape);
    return { id: item.instanceId, value: item.value, unit: item.unit, scope: scope, name: name,
      recipient: recipient === "enemy" ? "敵" : party[recipient]?.agent,
      referenceOwner: entry?.reference_owner === "本人" || entry?.reference_owner === "装備者"
        ? actor : entry?.reference_owner,
      referenceTiming: entry?.reference_timing, sourceUrl: source?.source_url,
      category: item.category,
      actor: actor || "手動効果", trigger: entry?.trigger, stacks: entry?.stacks,
      label: Array.from(new Set([actor, type, origin, modifier,
        source?.modification_name].filter(Boolean))).join("・") || name || "発動元未確定" };
  }

  function formulaHtml(terms, includeScope) {
    var labelCounts = new Map();
    terms.forEach(function (term) { labelCounts.set(term.label, (labelCounts.get(term.label) || 0) + 1); });
    return '<span class="buff-formula">' + terms.map(function (term, index) {
      var sign = index ? (term.value < 0 ? " − " : " ＋ ") : (term.value < 0 ? "−" : "");
      var scope = SHORT_SCOPES.get(term.scope) || term.scope || "全般";
      var label = term.label;
      if (labelCounts.get(label) > 1 && term.name && !label.includes(term.name)) label += "・" + term.name;
      if (includeScope) label += "・" + scope;
      var detail = [term.name, term.actor + " → " + term.recipient, term.scope,
        L.isValid(term.trigger) ? "発動条件：" + term.trigger : null,
        L.isValid(term.referenceOwner) ? "参照元：" + term.referenceOwner : null,
        L.isValid(term.referenceTiming) ? "参照時点：" + term.referenceTiming : null,
        term.category ? "集計区分：" + term.category : null,
        term.sourceUrl ? "出典：" + term.sourceUrl : null,
        term.stacks == null ? null : "重数：" + term.stacks].filter(Boolean).join("\n");
      return esc(sign) + '<span data-contribution="' + esc(term.id) + '" title="' + esc(detail) +
        '"><span class="numeric-token">' +
        esc(L.formatBuffAmount(Math.abs(term.value), term.unit).replace(/^\+/, "")) +
        '</span>（' + esc(label) + '）</span>';
    }).join("") + '</span>';
  }

  var VERIFIED_ATTACKS = {
    "シード": [
      { type: "通常攻撃", name: "落花・殲滅", element: "電気" },
      { type: "通常攻撃", name: "落花・崩墜", element: "電気" },
      { type: "終結スキル", name: "機巧ガーデン・開花！", element: "電気" }
    ],
    "シーシィア": [
      { type: "コアパッシブ", name: "骨蝕み", element: "電気", variant: "regular", label: "骨蝕み（通常）" },
      { type: "心象映画", name: "骨蝕み", element: "電気", variant: "special", label: "骨蝕み（特殊・M4／M6）", mindscape: 4 }
    ],
    "フィオニー・レファエラ": [
      { type: "通常攻撃", name: "生を裁く", element: "炎" },
      { type: "通常攻撃", name: "炎で処す", element: "炎" },
      { type: "通常攻撃", name: "溶かし尽くす", element: "炎" },
      { type: "強化特殊スキル", name: "燎火一閃", element: "炎" },
      { type: "強化特殊スキル", name: "灼焔", element: "炎" },
      { type: "強化特殊スキル", name: "落火", element: "炎" },
      { type: "終結スキル", name: "万死に甦生を", element: "炎" }
    ]
  };
  var attackSelections = new Map();

  function anomalyOptions(agent, mindscape, potential, potentialStage) {
    return L.anomalyAttackOptions(DS.getDB(), agent, mindscape, potential, potentialStage).map(function (entry) {
      return { type: entry[0], name: entry[0] + "ダメージ", variant: entry[1], element: entry[2], anomaly: true,
        label: entry[0] + "ダメージ" + (entry[1] ? "（" + entry[1] + "）" : "") };
    });
  }

  function automaticResults(section) {
    return anomalyOptions(section.title, section.mindscape, section.potential, section.potentialStage)
      .map(function (attack) { var result = attackResult(section, attack, attack.element);
        var note = attack.type === "耀変" && section.yaobianSource
          ? section.yaobianSource + "：本人が耀変を発動した時、耀変のダメージ倍率に追加 +12%（原文確認済み・合成は保留）" : "";
        if (section.velinaAbility && attack.type === "狂咲") {
          if (attack.variant === "旋風・竜巻の爆発（風化）") {
            note = "V-8：霧散時の爆発が風属性状態異常の敵に命中した場合（付与者の個別判定なし）。確認済みの固有バフなし。";
          } else if (attack.variant === "終結重撃・風属性状態異常") {
            note = "V-10：追加能力" + section.velinaAbility + "。成立時に終結重撃が風属性状態異常の敵に命中（付与者の個別判定なし）。確認済みの固有バフなし。";
          }
        }
        var individual = section.fionyCrit;
        if (attack.type !== "狂咲" || attack.variant !== "炎で処す" ||
            result.groups.some(function (group) { return group.items.some(function (item) { return item.effect_id === "F-9"; }); })) {
          individual = null;
        }
        return { attack: attack, result: result, note: note, individual: individual }; })
      .filter(function (entry) { return entry.result.groups.length > 0 || !!entry.note || !!entry.individual; });
  }

  function attackOptions(agent, mindscape) {
    var options = new Map((VERIFIED_ATTACKS[agent] || []).filter(function (attack) {
      return !attack.mindscape || mindscape >= attack.mindscape;
    }).map(function (attack) {
      return [attack.type + ":" + attack.name, attack];
    }));
    DS.effectsByOwner(agent).forEach(function (effect) {
      if (!L.isValid(effect.damage_scope) ||
          effect.wikiScopeEligible !== true) return;
      effect.damage_scope.split("／").forEach(function (scope) {
        var parts = scope.split(/[:：]/);
        if (parts.length !== 2 || !L.ATTACK_TYPES.includes(parts[0]) || /発動中|命中時|状態|ダメージ/.test(parts[1])) return;
        var key = parts.join(":");
        if (!options.has(key)) options.set(key, { type: parts[0], name: parts[1] });
      });
    });
    var attacks = Array.from(options.values());
    var party = state().party;
    if (agent === "悠真") {
      var slot = party.findIndex(function (m) { return m.agent === agent; });
      if (slot >= 0 && party.filter(function (m) { return m.agent === agent; }).length === 1) {
        L.hrOutputs.forEach(function (output) {
          attacks.push(Object.assign({ ownerSlot: slot }, output));
        });
      }
    }
    if (party.some(function (member) { return member.agent === agent; }) &&
        party.some(function (member) { return member.agent === "0号・アンビー"; })) {
      attacks.push({ type: "追加攻撃", name: "銀星の適用確認", label: "追加攻撃（銀星の適用確認）", silverStarCheck: true });
    }
    return attacks;
  }

  function attackKey(attack) {
    if (attack.outputKey) return attack.outputKey;
    return [attack.type, attack.name, attack.variant || ""].join(":");
  }

  function invalidateHrSelection() {
    var current = attackSelections.get("悠真");
    if (L.hrOutputs.some(function (output) { return output.outputKey === current?.key; })) {
      attackSelections.set("悠真", { key:"unselected", open:current.open });
    }
  }

  function selectionFor(agent) {
    var saved = state().damageSelections[agent];
    var current = attackSelections.get(agent);
    if (agent === "悠真") {
      var member = state().party.find(function (m) { return m.agent === agent; });
      if (L.hrOutputs.some(function (o) { return o.outputKey === saved?.key; })) saved = null;
      if (current?.member && (current.member !== member || current.stage !== member?.potentialStage ||
          current.awakening !== member?.potential)) {
        invalidateHrSelection();
        current = attackSelections.get(agent);
      } else if (current?.member) {
        return current;
      }
    }
    return typeof saved?.key === "string" && !/^(混沌|狂咲|乱流|耀変|極性混沌|透徹|鋭撃|暴傷):/.test(saved.key)
      ? { key: saved.key, element: saved.element || "", open: current?.open,
          silverStar: saved.key === L.SILVER_STAR_ATTACK_KEY && typeof saved.silverStar === "boolean"
            ? saved.silverStar : undefined }
      : current && !current.anomaly && current.key !== L.SILVER_STAR_ATTACK_KEY && !/^(透徹|鋭撃|暴傷):/.test(current.key || "") ? current : { element: "", open: current?.open };
  }

  function selectedAttackIndex(options, selection) {
    return selection.key ? options.findIndex(function (attack) { return attackKey(attack) === selection.key; }) : 0;
  }

  function silverStarLabel(value) {
    return value === true ? "あり" : value === false ? "なし" : "未指定";
  }

  function attackResult(section, attack, element, silverStar) {
    var enemyGroups = section.enemyAttackGroups || [];
    var groups = section.attackGroups.concat(attack.anomaly ? enemyGroups : enemyGroups.filter(function (group) {
      return L.damageResistanceKind(group.category);
    }));
    if (!attack.anomaly) groups = groups.filter(function (group) {

      return !specialBuffKind(group.category, group.scope) ||
        (group.scope && (group.scope.includes(":") || group.scope.includes("：")));
    });
    var result = L.attackTotals(groups, Object.assign({}, attack,
      { element: attack.element || element },
      attack.silverStarCheck ? { silverStar: silverStar,
        silverStarSourceActive: state().party[state().combatConditions?.activeMember]?.agent === "0号・アンビー" } : {}),
      { allStats: true, hr: { slot: section.slot, agent: section.title,
        potential: section.potential, potentialStage: section.potentialStage } });
    if (!attack.anomaly) {
      result.pending = result.pending.filter(function (item) {
        var scope = section.attackSources.get(item.instanceId)?.scope;

        return !/^(?:幻色効果の敵への状態異常蓄積|(?:炎蝕中の敵への|異常メンバーの)?状態異常ダメージ(?:（幻色の対象）)?)$/.test(scope || "");
      });
    }
    return result;
  }

  function attackTerm(section, attack, item) {
    var term = section.attackSources.get(item.instanceId);
    if (!attack.outputKey || item.effect_id !== "HR-1") return term;
    return Object.assign({}, term, {scope:attack.name, name:"払暁の会心率（覚醒範囲）", trigger:attack.event});
  }

  function hrNotice(section, attack) {
    if (!attack.outputKey) return "";
    var ordinary = attack.outputKey === "REL21395382/1201/zanshin";
    var comparison = "以下の汎用補正は仮定比較用で、実際に発生する出力への適用結果ではありません。";
    if (section.potential === "not_released") return ordinary
      ? "残心は未覚醒でも発生可能ですが、払暁の拡張対象外です。"
      : "未覚醒のため" + attack.name + "の発生条件は不成立です。払暁の拡張対象外です。" + comparison;
    if (section.potential !== "released" || ![1,2,3,4,5,6].includes(section.potentialStage))
      return ordinary ? "残心は未覚醒でも発生可能です。覚醒段階が不明のため払暁の拡張を保留します。"
        : "覚醒段階が不明のため、" + attack.name + "の発生条件の成立と払暁の拡張可否はともに不明です。" + comparison;
    return "選択条件を仮定。実発生は未確認。才覚の参照時点が不明のため会心ダメージの拡張は保留。";
  }

  function renderAttackRows(section, attack, element, silverStar, automaticResult) {
    var result = automaticResult || attackResult(section, attack, element, silverStar);
    var html = result.groups.map(function (group) {
      if (group.items.length === 1 && group.items[0].effect_id === "HR-1") {
        return '<div class="buff-row" data-calculation-category="crit_rate"><span class="buff-stat">会心率</span>' +
          '<strong class="buff-amount">' + esc(L.formatBuffAmount(group.total, group.unit)) +
          '</strong><span data-contribution="' + esc(group.items[0].instanceId) + '">悠真・払暁</span></div>';
      }
      return '<div class="buff-row" data-calculation-category="' + esc(group.category) +
        '"><span class="buff-stat">' + esc(group.label + (group.separate ? "（個別）" : "")) +
        '</span><strong class="buff-amount">' + esc(L.formatBuffAmount(group.total, group.unit)) +
        '</strong>' + formulaHtml(group.items.map(function (item) {
          return Object.assign({}, attackTerm(section, attack, item), { value: item.value });
        }), true) + '</div>';
    }).join("");
    if (!html) html = '<p class="buff-none">適用を確認できるバフはありません。</p>';
    if (attack.outputKey) html = '<p class="buff-scope" data-hr-notice>' + esc(hrNotice(section, attack)) + '</p>' + html;
    if (attack.silverStarCheck && silverStar === undefined) {
      html += '<p class="buff-scope">対象の銀星が未指定のため、銀星限定の補正は保留です。</p>';
    }
    if (attack.anomaly && !automaticResult) html = '<p class="buff-scope">明示された適用分を表示。元状態異常の蓄積者、会心・暴傷の成立は判定しません。</p>' + html;
    if (!automaticResult && result.pending.length) html += '<p class="buff-scope">適用保留：' +
      esc(result.pending.map(function (item) {
        var term = attackTerm(section, attack, item);
        if (item.effect_id === "HR-1") return "払暁の会心率（適用保留）";
        return term.name + " " + L.formatBuffAmount(term.value, term.unit) +
          (item.applicability?.reason ? "［" + item.applicability.reason + "］" : "") + "（" + term.label +
          "・" + (term.scope || "全般") + "）";
      }).join("、")) + '</p>';
    return html;
  }

  function renderAutomaticAnomalies(section) {
    return automaticResults(section).map(function (entry) {
      var individual = entry.individual;
      return '<details class="attack-panel" data-auto-anomaly="' + esc(entry.attack.type) + '"><summary>' +
        esc(entry.attack.label) + '</summary>' +
        (entry.result.groups.length ? renderAttackRows(section, entry.attack, entry.attack.element, undefined, entry.result) : "") +
        (individual ? '<div class="buff-row" data-individual-effect="F-9"><span class="buff-stat">' + esc(individual.stat) +
          '</span><strong class="buff-amount">' + esc(individual.amount) + '</strong><span class="buff-scope">' +
          esc(individual.condition + " ／ " + individual.source) + '</span></div>' : "") +
        (entry.note ? '<p class="buff-scope" data-attack-note>' + esc(entry.note) + '</p>' : "") + '</details>';
    }).join("");
  }

  function renderAttackPanel(section, index) {
    var options = attackOptions(section.title, section.mindscape);
    if (!options.length) return "";
    var selection = selectionFor(section.title);
    var selectedIndex = selectedAttackIndex(options, selection);
    var selected = options[selectedIndex];
    return '<details class="attack-panel" data-attack-panel="' + index + '"' +
      (selection.open ? ' open' : '') + '><summary>攻撃別の適用バフ</summary>' +
      '<label class="fld"><span>攻撃</span><select data-attack-choice>' + (!selected ? '<option value="-1" selected disabled>攻撃を選択</option>' : '') + options.map(function (attack, i) {
        return '<option value="' + i + '"' + (i === selectedIndex ? ' selected' : '') +
          '>' + esc(attack.label || attack.type + "：" + attack.name) + '</option>';
      }).join("") + '</select></label><label class="fld"><span>攻撃の属性</span><select data-attack-element' +
      (selected?.element ? ' disabled' : '') + '><option value="">未指定</option>' +
      Array.from(new Set(["物理", "炎", "氷", "電気", "エーテル", "風"].concat(selected?.element || []))).map(function (element) {
        return '<option' + (element === (selected?.element || selection.element) ? ' selected' : '') +
          '>' + element + '</option>';
      }).join("") + '</select></label>' + (selected?.silverStarCheck
        ? '<label class="fld"><span>対象の銀星</span><select data-silver-star>' +
          ["未指定", "あり", "なし"].map(function (label, i) {
            var value = ["", "true", "false"][i];
            return '<option value="' + value + '"' + (silverStarLabel(selection.silverStar) === label ? ' selected' : '') +
              '>' + label + '</option>';
          }).join("") + '</select></label>' : '') + '<p class="buff-scope">一般与ダメージと一致する属性与ダメージを合算します。技などの適用範囲が限定された他の補正は区分別に表示します。</p><div data-attack-results>' +
      (selected ? renderAttackRows(section, selected, selection.element, selection.silverStar) : "") + '</div></details>';
  }


  var separateMechanics = new Set(["RM-7", "VM-5", "V-18", "FM-4"]);
  var internalAnomalyHolds = new Set(["F-3", "F-13", "RM-5", "RM-8", "V-4"]);

  function specialBuffKind(category, scope) {
    if (/^(?:stat|resource):透徹力$/.test(category)) return "透徹力";
    if (/^stat:.*透徹ダメージ$/.test(category)) return "透徹ダメージ";
    if (/^stat:.*鋭撃ダメージ$/.test(category)) return "鋭撃ダメージ";
    if (category === "rupture_crit_dmg") return "暴傷ダメージ";
    if (category === "def_ignore" && /鋭撃ダメージ$/.test(scope || "")) return "防御力無視";
    return "";
  }


  var potentialEvidence = {
    "LY-04": ["衝撃力", "5 / 7.5 / 10 / 12.5 / 15%", "本人が挟撃中・控え状態で通常攻撃／ダッシュ攻撃／回避反撃を行う時"],
  };

  function potentialEvidenceRows(party, entries) {
    return entries.filter(function (entry) {
      return entry.effect_id === "LY-04" && potentialEvidence[entry.effect_id] && party[entry.memberIndex]?.potential === "released";
    }).map(function (entry) {
      var effect = potentialEvidence[entry.effect_id];
      var member = party[entry.memberIndex];
      var inactive = entry.activationStatus === "off" ||
        (entry.effect_id === "LY-04" && state().combatConditions?.activeMember === entry.memberIndex);
      return { id: entry.effect_id, text: registeredSourceLabel(entry.effect_id) + "：" + effect[0] +
        "（原文順 +" + effect[1] + "） ／ " + effect[2] + " ／ " +
        (member.potentialStage ? "選択 Lv." + member.potentialStage : "解放段階未指定") +
        (inactive ? "・適用外" : "・戦闘条件付き") + "。段階対応未確認・合計対象外。" };
    });
  }

  function normalSummary(aggregation, res, party) {
    var entries = aggregation.confirmed.concat(aggregation.uncertain, aggregation.notApplicable);
    var byInstance = new Map(entries.map(function (entry) { return [entry.instanceId, entry]; }));

    var references = new Map();
    entries.forEach(function (entry) {
      if (entry.activationStatus === "off" || survivalStat(entry.calculationCategory, entry.target_stat, entry.targetType) ||
          (L.isTotalExcludedCategory(entry.calculationCategory) && entry.target_stat !== "透徹力")) return;
      var stat = /HP/.test(entry.reference_stat || "") ? "hp" :
        /防御力/.test(entry.reference_stat || "") ? "def" : "";
      if (!stat) return;
      var owner = entry.reference_owner;
      var index = !L.isValid(owner) || owner === "装備者" || owner === entry.owner ? entry.memberIndex :
        party.findIndex(function (member) { return member.agent === owner; });
      if (index == null || index < 0) return;
      if (!references.has(index)) references.set(index, new Set());
      references.get(index).add(stat);
    });

    function visibleEntry(entry, recipient) {
      if (L.isTotalExcludedCategory(entry.calculationCategory)) return false;
      var type = survivalStat(entry.calculationCategory, entry.target_stat, entry.targetType);
      if (!type) return true;
      if (type === "survival") return false;
      if (recipient != null) return references.get(recipient)?.has(type);
      var indices = (entry.appliedRecipients || []).concat(entry.unresolvedRecipients || []);
      if (!indices.length && entry.targetType === "self") indices = [entry.memberIndex];
      if (!indices.length) indices = Array.from(references.keys());
      return indices.some(function (index) { return references.get(index)?.has(type); });
    }
    function comparisonOnly(entry) {
      return entry.effect_id === "R-1-BASE-COMPARISON";
    }
    function resolvedIndividual(entry) {
      return entry.effect_id === "F-9" && entry.activationStatus === "on" &&
        entry.resolutionStatus === "resolved";
    }
    function visiblePending(entry, recipient) {
      return !entry.entitySeparate && !comparisonOnly(entry) && !resolvedIndividual(entry) &&
        !separateMechanics.has(entry.effect_id) &&
        !internalAnomalyHolds.has(entry.effect_id) && visibleEntry(entry, recipient);
    }
    var pending = new Set(aggregation.uncertain.filter(function (entry) {
      return visiblePending(entry);
    }).map(function (entry) { return entry.instanceId; }));
    aggregation.confirmed.forEach(function (entry) {
      if (entry.unresolvedRecipients.some(function (recipient) { return visiblePending(entry, recipient); })) {
        pending.add(entry.instanceId);
      }
    });
    aggregation.notApplicable.forEach(function (entry) {
      if ((entry.activationStatus === "unset" || entry.resolutionStatus === "unresolved") && visiblePending(entry)) {
        pending.add(entry.instanceId);
      }
    });
    res.unassigned.forEach(function (entry) {
      if (visiblePending(entry)) pending.add(entry.instanceId);
    });
    L.abilityCoverage(DS.getDB(), party).forEach(function (entry) {
      if (entry.verdict === "active" && entry.componentsStatus === "not_recorded") pending.add(entry.ability_id);
    });
    var referenceReasons = new Set(aggregation.uncertain.filter(function (entry) {
      return entry.reason === "発動時の会心率が未入力";
    }).map(function (entry) { return entry.owner + "：" + entry.reason; }));
    var held = new Set(res.heldBack.filter(function (item) {
      return visibleEntry(item.entry, item.recipient);
    }).map(function (item) { return item.entry.instanceId; }));
    var flags = { activation: false, max: false };
    var labels = { atk_flat: "攻撃力", atk_pct: "攻撃力", hp_flat: "最大HP", hp_pct: "最大HP",
      def_flat: "防御力", def_pct: "防御力", crit_dmg_scoped: "会心ダメージ",
      dmg_general: "与ダメージ", dmg_scoped: "与ダメージ", taken_general: "被ダメージ",
      taken_scoped: "被ダメージ" };

    function section(title, store, recipient, subtitle) {
      var rows = [], attackGroups = [], attackSources = new Map(), specialRows = [];
      function addRow(group, label, amount, terms) {
        var kind = specialBuffKind(group.category, group.scope);
        var row = { label: kind || label, category: group.category,
          amount: L.formatBuffAmount(amount, group.unit),
          scope: SHORT_SCOPES.get(group.scope) || group.scope, terms: terms };
        if (kind) {
          var attribute = /^(物理|炎|氷|電気|エーテル|風|玄墨)属性(?:の)?(?:透徹|鋭撃)ダメージ/.exec(group.scope || "")?.[1];
          if (amount !== 0 && (!attribute || DS.getDB().agent_master?.[title]?.attribute === attribute)) specialRows.push(row);
        } else if (recipient === "enemy" || L.isGeneralBuffScope(group.scope) || group.category === "anomaly_crit_dmg") {
          rows.push(row);
        }
      }
      (store?.groups || []).forEach(function (group) {

        if (/^(?:crit_rate(?:[:_]|$)|stat:会心率(?:[（(]|$))/.test(group.category || "")) {
          if (title === "悠真" && group.category === "crit_rate") {
            group.items.forEach(function (item) {
              if (item.effect_id !== "HR-1" || item.instanceId !== recipient + ":HR-1" || !item.counted) return;
              attackGroups.push(Object.assign({}, group, {items:[item], total:item.value}));
              attackSources.set(item.instanceId, contribution(item, byInstance.get(item.instanceId), party, group.scope, recipient));
            });
          }
          return;
        }
        var groupType = survivalStat(group.category, "", recipient);
        if (groupType === "survival" || (groupType && !references.get(recipient)?.has(groupType))) return;
        var shown = group.items.filter(function (item) {
          var entry = byInstance.get(item.instanceId);
          return !entry || visibleEntry(entry, recipient);
        });
        var label = labels[group.category] || group.label;
        if (label === group.category && /[a-z_]/i.test(label)) label = group.items[0]?.effect_name || "その他の効果";
        var contributors = group.items.filter(function (item) { return item.counted; });
        if (group.total !== null && contributors.length &&
            contributors.every(function (item) { return shown.includes(item); })) {
          var terms = contributors.map(function (item) {
            return contribution(item, byInstance.get(item.instanceId), party, group.scope, recipient);
          });
          addRow(group, label, group.total, terms);
          attackGroups.push(group);
          terms.forEach(function (term) { attackSources.set(term.id, term); });
        }
        shown.forEach(function (item) {
          if (item.heldReason === "aggregation_rule_unknown") held.add(item.instanceId);
          if (!(item.counted || item.separate)) return;
          if (item.activationOrigin === "assumed") flags.activation = true;
          if (item.valueBasis === "reference_max_assumed") flags.max = true;
          if (item.separate) {
            var term = contribution(item, byInstance.get(item.instanceId), party, group.scope, recipient);
            addRow(group, label, item.value, [term]);
            attackGroups.push(Object.assign({}, group, { items: [item] }));
            attackSources.set(term.id, term);
          }
        });
      });
      aggregation.confirmed.forEach(function (entry) {

        if (entry.calculationCategory !== "resource:透徹力" || entry.aggregationRule !== "separate" ||
            !entry.appliedRecipients.includes(recipient) || entry.stackConflict || !L.isNum(entry.value)) return;
        var item = { instanceId: entry.instanceId, effect_name: entry.effect_name,
          value: entry.value, unit: entry.unit, category: entry.calculationCategory };
        var scope = L.isValid(entry.damage_scope) ? entry.damage_scope : null;
        addRow({ category: item.category, unit: item.unit, scope: scope }, "透徹力", item.value,
          [contribution(item, entry, party, scope, recipient)]);
      });
      return { title: title, subtitle: subtitle, rows: rows, specialRows: specialRows,
        attackGroups: attackGroups, attackSources: attackSources };
    }
    var db = DS.getDB();
    var velina = "ヴェリナ・エガード";
    var hasVelina = party.some(function (member) { return member.agent === velina; });
    var ability = hasVelina && L.evaluateAbility(L.findAbility(db, velina, "お茶会の礼節"), party, db.agent_master).verdict;
    var sections = party.map(function (m, i) {
      var fiony = byInstance.get(i + ":F-9");
      var yaobian = byInstance.get(i + ":RM-8");
      return Object.assign(section(m.agent || "未選択", res.members[i], i, "メンバー " + (i + 1) + "の汎用バフ"),
        { slot: i, mindscape: m.mindscape, potential: m.potential, potentialStage: m.potentialStage,
          velinaAbility: m.agent === velina ? ({ active: "成立", inactive: "不成立", unknown: "未確定" })[ability] : null,
          fionyCrit: fiony && resolvedIndividual(fiony) ? {
            stat: "状態異常会心ダメージ（個別）", amount: "+40%",
            condition: "「炎で処す」の狂咲が会心した時（技固有補正・合計に加算しない）",
            source: [m.agent, fiony.source?.source_type, fiony.source?.source_name].filter(Boolean).join("・")
          } : null,
          yaobianSource: m.mindscape >= 4 && yaobian?.activationStatus === "on" ? registeredSourceLabel("RM-8") : "" });
    });
    var enemy = section("敵へのデバフ", res.enemy, "enemy");
    sections.forEach(function (entry) {
      entry.enemyAttackGroups = enemy.attackGroups;
      enemy.attackSources.forEach(function (source, id) { entry.attackSources.set(id, source); });
    });
    sections.push(enemy);
    var notes = [];
    var assumptions = [];
    if (flags.activation) assumptions.push("発動");
    if (flags.max) assumptions.push("参照上限");
    if (assumptions.length) notes.push("仮定あり：" + assumptions.join("・"));
    if (pending.size) notes.push("未反映 " + pending.size + "件");
    if (held.size) notes.push("合算保留 " + held.size + "件");
    notes.push(...referenceReasons);
    var pendingRows = Array.from(pending, function (id) { return byInstance.get(id) || { instanceId: id }; });
    var heldRows = Array.from(held, function (id) {
      var matching = res.heldBack.filter(function (item) { return item.entry.instanceId === id; });
      return Object.assign({}, matching[0]?.entry || byInstance.get(id) || { instanceId: id },
        { heldReasons: matching.length ? Array.from(new Set(matching.map(function (item) {
          return item.reason;
        }))) : ["aggregation_rule_unknown"] });
    });
    var mechanismRows = entries.filter(function (entry) { return separateMechanics.has(entry.effect_id); });
    var internalRows = aggregation.uncertain.concat(aggregation.notApplicable).filter(function (entry) {
      return comparisonOnly(entry) || (internalAnomalyHolds.has(entry.effect_id) &&
        (entry.resolutionStatus === "unresolved" || entry.valueStatus !== "not_evaluated" || entry.activationStatus === "unset"));
    });
    var scorch = entries.some(function (entry) { return entry.effect_id === "F-13"; });
    var sublimationM2 = entries.some(function (entry) { return entry.effect_id === "RM-5" && entry.activationStatus !== "off"; });
    var entityRows = aggregation.notApplicable.filter(function (entry) { return entry.entitySeparate; });
    return { sections: sections, notes: notes, potentialEvidence: potentialEvidenceRows(party, entries),
      pending: pendingRows, held: heldRows, entities: entityRows, mechanisms: mechanismRows, internal: internalRows, scorch: scorch, sublimationM2: sublimationM2 };

  }

  function pendingDetails(label, entries, party) {
    if (!entries.length) return "";
    var rows = entries.map(function (entry) {
      var recipients = entry.targetType === "enemy" ? "敵" : Array.from(new Set(
        (entry.appliedRecipients || []).concat(entry.unresolvedRecipients || [])
      )).map(function (index) { return party[index]?.agent; }).filter(Boolean).join("、") || "未確定";
      if (entry.entitySeparate) {
        recipients = entry.targetInfo?.entity || entry.target || "召喚物・特殊エンティティ";
        recipients += " ／ " + (L.isNum(entry.candidateValue)
          ? L.formatBuffAmount(entry.candidateValue, entry.unit) + "（登録効果量）" : "効果量未取得");
      }
      var reason = entry.reason || (entry.activationStatus === "unset" ? "発動条件が未設定" :
        entry.heldReasons ? entry.heldReasons.map(function (key) {
          return key === "stack_conflict_unresolved" ? "同名効果の競合優先順位が未確定" : "適用・合算規則の確認待ち";
        }).join("、") : "適用条件・受益者または構成効果の確認待ち");
      var input = !entry.entitySeparate && (entry.activationStatus === "unset" || /未入力|詳細設定で/.test(reason));
      var source = entry.source;
      var owner = entry.owner || party[entry.memberIndex]?.agent || "発生元未確定";
      if (source?.source_type === "ポテンシャル覚醒" ||
          UI.sourceTypeLabel(source?.source_type, source?.required_mindscape).startsWith("心象映画")) {
        owner = [owner, UI.sourceTypeLabel(source.source_type, source.required_mindscape),
          source.source_type === "ポテンシャル覚醒" ? entry.effect_name : source.source_name].filter(Boolean).join("・");
      }
      var url = source?.source_url;
      var link = /^https:\/\//.test(url || "") ? ' <a href="' + esc(url) +
        '" target="_blank" rel="noopener noreferrer">出典</a>' : "";
      return '<li><strong>' + esc(entry.effect_name || entry.source?.source_name || entry.effect_id || entry.instanceId) +
        '</strong> ' + esc(owner + " → " +
          recipients + " ／ " + (L.isValid(entry.damage_scope) ? entry.damage_scope : "範囲未指定") + " ／ " + reason) +
        (input ? ' <a href="#advanced-settings" data-open-buff-settings>詳細設定を開く</a>' : '') + link + '</li>';
    });
    return '<details class="phase5-details"><summary>' + label + ' ' + entries.length +
      '件の内訳</summary><ul>' + rows.join("") + '</ul></details>';
  }

  function hrNotes(party) {
    if (!party.some(function (m) { return m.agent === "悠真"; })) return [];
    return ["HR-P-CRIT", "HR-P-CRIT-DMG"].map(function (id) {
      return "悠真・覚醒I〜VIの追雷・残心・残心・飛花 ／ " + id + " ／ " + L.hrEvidence(id);
    });
  }

  function reviewDetails(aggregation, totals, party) {
    var db = DS.getDB();
    var providers = party.flatMap(function (member, index) {
      if (!member.agent) return [];
      return [member.agent, member.engine].concat((member.discs || []).map(function (disc) {
        return disc.set;
      })).filter(Boolean).map(function (owner) { return { owner: owner, member: index }; });
    });
    var audited = L.sourceCoverage(db, providers, aggregation, totals);
    var bySource = providers.map(function (provider) {
      var ids = new Set(db.effects.filter(function (effect) { return effect.owner === provider.owner; })
        .map(function (effect) { return effect.effect_id; }));
      var related = aggregation.confirmed.filter(function (entry) {
        return entry.memberIndex === provider.member && ids.has(entry.effect_id);
      });
      var entries = related.reduce(function (sum, entry) {
        return sum + (entry.targetType === "enemy" ? 1 : entry.appliedRecipients.length);
      }, 0);
      return "<li>" + esc((party[provider.member]?.agent || "") + " ／ " +
        DS.displayName(db.engines.some(function (engine) { return engine.name === provider.owner; }) ?
          "w_engine" : "agent", provider.owner) + " ／ 登録 " + ids.size +
        "効果ID、対象判定済み " + entries + "受益者別件") + "</li>";
    });
    var rows = audited.map(function (entry) {
      return '<li>' + esc(entry.owner + " ／ " + entry.id + " ／ " + entry.status) + '</li>';
    });
    var assumptionRows = party.filter(function (member) { return !!member.agent; }).map(function (member) {
      var skill = L.memberSkillLevel(member), core = member.coreSkill ?? 7;
      return "<li>" + esc(member.agent + " ／ スキル " + skill + (Object.hasOwn(member, "skillLevel") ? "（手動）" : "（自動）") +
        " ／ コア " + core + (core === 7 ? "（既定値と同値）" : "（変更値）")) + "</li>";
    });
    var instances = aggregation.confirmed.filter(function (entry) {
      if (L.hrEvidence(entry.effect_id)) return false;
      return entry.activationOrigin === "assumed" || entry.valueBasis === "max_assumed" ||
        entry.reference_stat || entry.stacks != null;
    }).map(function (entry) {
      return "<li>" + esc((entry.source?.source_name || entry.effect_id) + " ／ " +
        (entry.activationOrigin || entry.activationStatus || "発動中") +
        (entry.stacks == null ? "" : " ／ " + entry.stacks + "重") +
        (entry.valueBasis ? " ／ " + entry.valueBasis : "") +
        (entry.reference_stat ? " ／ 参照 " + entry.reference_stat + "（" +
          (entry.reference_owner || "所有者未確定") + "・" +
          (entry.reference_timing || "時点未確定") + "）" : "")) + "</li>";
    });
    return '<details class="phase5-details"><summary>集計前提・発生元点検</summary><p>発動設定・仮定の状態で集計します。</p><ul>' +
      assumptionRows.concat(instances, hrNotes(party).map(function (note) { return "<li>" + esc(note) + "</li>"; })).join("") + '</ul><h4>発生元別の登録状況</h4><ul>' +
      bySource.join("") + '</ul><h4>公式原文監査との照合</h4><p>以下の個別照合を除く範囲は監査未実施です。</p><ul>' +
      rows.join("") + '</ul></details>';
  }

  function sublimationM2Label() {
    return registeredSourceLabel("RM-5") + "：本人の昇華倍率に追加 +20%（原文確認済み・個別補正。合成は保留）";
  }
  var SCORCH_EFFECT = "炎蝕中の敵が状態異常ダメージを受けると、そのダメージに会心が発生し得る（会心率・派生種別への適用は別判定）";

  function renderSpecialBuffs(section) {
    if (!section.specialRows.length) return "";
    return '<details class="attack-panel" data-special-buffs><summary>命破・鋭御の補正</summary>' +
      section.specialRows.map(function (row) {
        return '<div class="buff-row" data-special-category="' + esc(row.category) +
          '"><span class="buff-stat">' + esc(row.label + (L.independentDamageBucket(row.category) ? "（独立乗算枠）" : "")) + '</span><strong class="buff-amount">' +
          esc(row.amount) + '</strong>' + (row.scope ? '<span class="buff-scope">' + esc(row.scope) + '</span>' : "") +
          formulaHtml(row.terms) + '</div>';
      }).join("") + '</details>';
  }

  function renderTotals(summary, party) {
    var html = '<h2>バフ・デバフ合計</h2>';
    if (!party.some(function (m) { return !!m.agent; })) {
      return html + '<p class="buff-none">エージェントを選ぶと合計が表示されます。</p>';
    }
    if (summary.scorch) html += '<p class="buff-scope">特殊効果：' + esc(SCORCH_EFFECT) + '</p>';
    if (summary.sublimationM2) html += '<p class="buff-scope">' + esc(sublimationM2Label()) + '</p>';
    if (summary.notes.length) html += '<ul class="summary-notes" aria-label="集計の前提">' +
      summary.notes.map(function (note) { return '<li>' + esc(note) + '</li>'; }).join("") + '</ul>';
    html += pendingDetails("未反映", summary.pending, party) + pendingDetails("合算保留", summary.held, party) +
      pendingDetails("召喚物への効果（別管理）", summary.entities, party) +
      pendingDetails("固有仕様（別管理）", summary.mechanisms, party) +
      pendingDetails("根拠確認待ち（内部保留）", summary.internal, party);
    if (summary.potentialEvidence.length) {
      html += '<details class="phase5-details" data-conditional-evidence><summary>条件付き個別補正</summary><ul>' +
        summary.potentialEvidence.map(function (row) {
          return '<li data-potential-evidence="' + esc(row.id) + '">' + esc(row.text) + '</li>';
        }).join("") +
        '</ul></details>';
    }
    return html + '<div class="buff-columns">' + summary.sections.map(function (section, index) {
      return '<section class="buff-col"><h3>' + esc(section.title) + '</h3>' +
        (section.subtitle ? '<p class="buff-col-caption">' + esc(section.subtitle) + '</p>' : '') +
        (section.rows.length ? section.rows.map(function (row) {
          var conditions = !section.subtitle ? row.terms.filter(function (term) {
            return L.isValid(term.trigger);
          }) : [];
          var detail = conditions.length ? '<details class="buff-formula"><summary>発動条件</summary><ul>' +
            conditions.map(function (term) {
              return '<li>' + esc(term.label + "：" + term.trigger) + '</li>';
            }).join("") + '</ul></details>' : '';
          return '<div class="buff-row"><span class="buff-stat">' + esc(row.label) +
            '</span><strong class="buff-amount">' + esc(row.amount) +
            '</strong>' + (row.scope ? '<span class="buff-scope">' + esc(row.scope) + '</span>' : '') +
            formulaHtml(row.terms) + detail + '</div>';
        }).join("") : '<p class="buff-none">表示できる効果はありません。</p>') + renderSpecialBuffs(section) + renderAttackPanel(section, index) + renderAutomaticAnomalies(section) + '</section>';
    }).join("") + '</div>';
  }

  function renderPartyEffects() {
    var s = state();
    var opts = partyOptions(s);
    var agg = L.buildAggregationInput(DS.getDB(), s.party, s.instances, opts);
    var res = L.aggregateStats(agg);
    var panel = document.getElementById("result-panel");
    var summary = normalSummary(agg, res, s.party);
    panel.innerHTML = renderTotals(summary, s.party) +
      (s.party.some(function (member) { return !!member.agent; }) ? reviewDetails(agg, res, s.party) : "");
    panel.querySelectorAll("[data-open-buff-settings]").forEach(function (link) {
      link.addEventListener("click", function () { document.getElementById("advanced-settings").open = true; });
    });
    panel.querySelectorAll("[data-attack-panel]").forEach(function (details) {
      var section = summary.sections[Number(details.dataset.attackPanel)];
      details.addEventListener("toggle", function () {
        if (!panel.contains(details)) return;
        var current = selectionFor(section.title);
        current.open = details.open;
        attackSelections.set(section.title, current);
      });
      details.addEventListener("change", function () {
        if (!panel.contains(details)) return;
        window.ZZZReference.reset(state().party);
        var choice = Number(details.querySelector("[data-attack-choice]").value);
        var element = details.querySelector("[data-attack-element]");
        var attack = attackOptions(section.title, section.mindscape)[choice];
        if (!attack) return;
        var previous = selectionFor(section.title);
        var selectedElement = element.disabled ? previous?.element || "" : element.value;
        var selection = { key: attackKey(attack), element: selectedElement, open: details.open, anomaly: attack.anomaly };
        if (attack.outputKey) {
          selection.members = state().party.map(function (m) { return m.agent; });
          selection.member = state().party[section.slot];
          selection.awakening = section.potential;
          selection.stage = section.potentialStage;
        }
        attackSelections.set(section.title, selection);
        var silverStarChoice = details.querySelector("[data-silver-star]");
        if (attack.silverStarCheck) {
          var saved = { key: attackKey(attack), element: selectedElement };
          if (silverStarChoice?.value === "true") saved.silverStar = true;
          if (silverStarChoice?.value === "false") saved.silverStar = false;
          state().damageSelections[section.title] = saved;
        } else if (attack.anomaly) state().damageSelections[section.title] = { key: attackKey(attack), element: selectedElement };
        else if (!attack.outputKey) delete state().damageSelections[section.title];
        if (!!attack.silverStarCheck !== !!silverStarChoice) {
          update();
          document.querySelector('[data-attack-panel="' + details.dataset.attackPanel +
            '"] [data-attack-choice]')?.focus({ preventScroll: true });
          return;
        }
        window.ZZZApp.save();
        element.disabled = !!attack.element;
        element.value = attack.element || selectedElement;
        details.querySelector("[data-attack-results]").innerHTML = renderAttackRows(section, attack, selectedElement, state().damageSelections[section.title]?.silverStar);
      });
    });

  }


  function summaryText(summary) {
    var lines = ["【汎用バフ・敵へのデバフ】"].concat(summary.notes);
    summary.sections.forEach(function (section) {
      if (!section.rows.length) return;
      lines.push(section.subtitle ? section.subtitle + " — " + section.title : section.title);
      section.rows.forEach(function (row) {
        lines.push("  " + row.label + (row.scope ? "［" + row.scope + "］" : "") + " " + row.amount);
      });
    });
    return lines.concat(specialBuffLines(summary), attackSummaryLines(summary)).join("\n");
  }

  function specialBuffLines(summary) {
    var sections = summary.sections.filter(function (section) { return section.specialRows.length > 0; });
    if (!sections.length) return [];
    return ["【命破・鋭御の補正】"].concat(sections.flatMap(function (section) {
      return [section.title].concat(section.specialRows.map(function (row) {
        return "  " + row.label + (L.independentDamageBucket(row.category) ? "（独立乗算枠）" : "") + " " + row.amount + (row.scope ? "［" + row.scope + "］" : "") +
          " ／ " + row.terms.map(function (term) { return term.label; }).join("、");
      }));
    }));
  }

  function attackSummaryLines(summary) {
    var lines = ["【攻撃別の適用バフ（汎用分を含む）】"];
    if (summary.potentialEvidence.length) {
      lines.push("【条件付き個別補正】");
      summary.potentialEvidence.forEach(function (row) { lines.push(row.text); });
    }
    if (summary.scorch) lines.push("特殊効果：" + SCORCH_EFFECT);
    if (summary.sublimationM2) lines.push(sublimationM2Label());
    summary.sections.forEach(function (section) {
      var selected = selectionFor(section.title);
      var options = attackOptions(section.title, section.mindscape);
      var attack = options[selectedAttackIndex(options, selected)];
      var displayed = automaticResults(section);
      if (attack) displayed.unshift({ attack: attack, result: attackResult(section, attack, selected.element, selected.silverStar) });
      displayed.forEach(function (entry) {
        var attack = entry.attack, result = entry.result;
        lines.push(section.title + " — " + (attack.label || attack.type + "：" + attack.name) +
          (attack.silverStarCheck ? " ／ 対象の銀星：" + silverStarLabel(selected.silverStar) : ""));
        if (attack.outputKey) lines.push("  " + hrNotice(section, attack));
        result.groups.forEach(function (group) {
          lines.push("  " + group.label + (group.separate ? "（個別）" : "") + " " +
            L.formatBuffAmount(group.total, group.unit));
          if (group.items.length === 1 && group.items[0].effect_id === "HR-1") {
            lines.push("    悠真・払暁");
            return;
          }
          lines.push("    " + group.items.map(function (item) {
            var term = attackTerm(section, attack, item);
            return L.formatBuffAmount(item.value, term.unit) + "（" + term.label + "・" +
              (SHORT_SCOPES.get(term.scope) || term.scope || "全般") + "）";
          }).join(" "));
        });
        if (entry.individual) {
          var individual = entry.individual;
          lines.push("  " + individual.stat + " " + individual.amount + " ／ " +
            individual.condition + " ／ " + individual.source);
        }
        if (entry.note) lines.push("  " + entry.note);
        if (!attack.anomaly && result.pending.length) lines.push("  適用保留：" + result.pending.map(function (item) {
          return item.effect_id === "HR-1" ? "払暁の会心率" : item.effect_name;
        }).join("、"));
      });
    });
    return lines;
  }

  function copyBuffList(detail) {
    var s = state();
    var opts = partyOptions(s);
    var agg = L.buildAggregationInput(DS.getDB(), s.party, s.instances, opts);
    var res = L.aggregateStats(agg);
    var summary = normalSummary(agg, res, s.party);
    var ordinaryTotals = detail ? L.aggregateStats(Object.assign({}, agg, {
      confirmed: agg.confirmed.filter(function (entry) { return !L.isSilverStarEffect(entry.effect_id) && !L.hrEvidence(entry.effect_id); })
    })) : null;
    var text = detail
      ? L.formatTotalsText(ordinaryTotals, s.party, { omitCategory: specialBuffKind }) + "\n\n" +
        specialBuffLines(summary).concat(attackSummaryLines(summary)).join("\n")
      : summaryText(summary);
    var header = ["【編成】"].concat(s.party.filter(function (member) {
      return !!member.agent;
    }).map(function (member) {
      return member.agent + " M" + (member.mindscape || 0) + " ／ " +
        (equipmentLabel(member) || "装備なし") + " ／ スキル" + L.memberSkillLevel(member) +
        "・コア" + (member.coreSkill ?? 7);
    }));
    header.push("DB " + DS.meta().data_version + " ／ コピー日時 " + new Date().toISOString());
    text = header.join("\n") + "\n\n" + text;
    if (detail) {
      var view = L.buildBuffView(DS.getDB(), s.party, s.instances, Object.assign({}, opts, {
        omitSilverStar: true,

        omitEffect: function (effect) { return !!L.hrEvidence(effect.effect_id) || Object.hasOwn(potentialEvidence, effect.effect_id) || ["HR-10","HR-11","GR-4"].includes(effect.effect_id); }
      }));
      text += "\n\n" + L.buildCopyText(view, s.party, {
        detail: true, equipmentLabel: equipmentLabel, ownerLabel: rowOwnerLabel
      });
    }
    if (detail) {
      var notes = hrNotes(s.party);
      if (notes.length) text += "\n\n" + notes.join("\n");
      text += window.ZZZReference.appendix();
    }
    var label = detail ? "詳細コピー" : "簡易コピー";
    function done() { window.ZZZApp.showNotice("バフ一覧を" + label + "でコピーしました。"); }
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { if (document.execCommand("copy")) done(); else throw new Error("copy"); }
      catch (e) { window.ZZZApp.showNotice("コピーに失敗しました。"); }
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try { Promise.resolve(navigator.clipboard.writeText(text)).then(done, fallback); }
      catch (e) { fallback(); }
    } else {
      fallback();
    }
  }

  function bindBuffToolbar() {
    var cs = document.getElementById("copy-simple");
    if (cs) cs.addEventListener("click", function () { copyBuffList(false); });
    var cd = document.getElementById("copy-detail");
    if (cd) cd.addEventListener("click", function () { copyBuffList(true); });
    var rs = document.getElementById("reset-adjust");
    if (rs) rs.addEventListener("click", function () {
      window.ZZZApp.resetAdjustments();
      window.ZZZApp.showNotice("参照型バフの設定・スタック数・条件付きバフの設定・特殊状態を初期設定に戻しました（編成と基礎ステータス入力は保持）。");
    });
  }

  function render() {
    var db = DS.getDB();
    if (!db) return;
    var current = attackSelections.get("悠真");
    if (current?.member && (current.members.some(function (agent, i) {
      return agent !== state().party[i]?.agent;
    }) || current.member.potential !== current.awakening || current.member.potentialStage !== current.stage ||
        !state().party.includes(current.member))) invalidateHrSelection();
    renderMemberEditors();
    renderPartyManager();
    var instances = L.resolveInstances(db, state().party, state().instances,
      partyOptions(state()));
    var conditionDefs = L.extractConditionDefs(db, state().party);
    renderConditionPanel(instances, conditionDefs);
    renderPartyEffects();
    window.ZZZReference.reset(state().party);
  }


  function bind() {
    bindPartyManager();
    bindBuffToolbar();
    var wrap = document.getElementById("panel-party");
    wrap.addEventListener("change", function (ev) {
      var el = ev.target;
      var mi = el.getAttribute("data-member");
      if (mi === null) return;
      var m = state().party[Number(mi)];
      var field = el.getAttribute("data-field");
      var kind = { agent: "agent", engine: "w_engine", "disc-set": "disc" }[field];
      var resolved = kind && DS.resolveName(kind, el.value);
      if (kind && el.value.trim() && !resolved) {
        el.setAttribute("aria-invalid", "true");
        var candidates = Array.from(el.list?.options || []).filter(function (option) {
          return option.value.toLowerCase().includes(el.value.trim().toLowerCase());
        }).slice(0, 3).map(function (option) { return option.value; });
        window.ZZZApp.showNotice("候補にない入力です。確定済みの選択を維持しました。" +
          (candidates.length ? " 候補 " + candidates.join("、") : ""));
        return;
      }
      if (field === "agent") {
        var name = resolved;
        if (name) {
          var dup = state().party.some(function (other, oi) {
            return oi !== Number(mi) && other.agent === name;
          });
          if (dup) {
            window.ZZZApp.showNotice("同一エージェントの重複編成はできません: " + name);
            el.value = m.agent;
            return;
          }
        }
        if (name !== m.agent) {
          clearMemberReferences(mi);
          m.engine = name ? DS.engineMotif(name) : "";
          m.refinement = 1;
          m.potential = "";
          m.potentialStage = null;
          m.agent = name;
        }
        window.ZZZApp.showNotice("");
      } else if (field === "potential") {
        m.potential = el.value;
        if (m.potential !== "released") m.potentialStage = null;
      } else if (field === "potentialStage") {
        m.potentialStage = el.value === "" ? null : Number(el.value);
      } else if (field === "skillLevel") {
        if (el.value === "auto") {
          delete m.skillLevel;
          m.skillLevelMode = "auto";
        } else if (/^([1-9]|1[0-6])$/.test(el.value)) {
          m.skillLevel = Number(el.value);
          m.skillLevelMode = "manual";
        } else {
          window.ZZZApp.showNotice("スキルレベルが不正です。");
          render();
          return;
        }
      } else if (field === "coreSkill") {
        var cv = parseInt(el.value, 10);
        m.coreSkill = isNaN(cv) ? 7 : Math.min(7, Math.max(1, cv));
      } else if (field === "engine") {

        setMemberEngine(mi, resolved);
      } else if (field === "disc-set") {
        var di = Number(el.getAttribute("data-disc"));
        var setName = resolved;
        if (setName) {

          var existing = -1;
          m.discs.forEach(function (d, oi) { if (oi !== di && d.set === setName) existing = oi; });
          if (existing >= 0) {
            m.discs[existing].count = Math.min(6, m.discs[existing].count + m.discs[di].count);
            m.discs.splice(di, 1);
            window.ZZZApp.showNotice("同一セットの重複選択を統合しました: " + setName);
            update();
            return;
          }
        }
        m.discs[di].set = setName;
      } else if (field === "disc-count") {
        var dci = Number(el.getAttribute("data-disc"));
        var want = Number(el.value);
        var others = m.discs.reduce(function (sum, d, oi) {
          return sum + (oi === dci ? 0 : (Number(d.count) || 0));
        }, 0);
        if (others + want > 6) {
          window.ZZZApp.showNotice("ディスクの合計は6枚までです。");
          el.value = String(m.discs[dci].count);
          return;
        }
        m.discs[dci].count = want;
      } else {
        return;
      }
      update();
    });
    wrap.addEventListener("click", function (ev) {
      var el = ev.target;
      if (el.hasAttribute("data-equip-motif")) {
        var motifIndex = Number(el.dataset.equipMotif);
        var motifMember = state().party[motifIndex];
        var motifEngine = DS.engineMotif(motifMember.agent);
        if (!motifEngine || motifMember.engine === motifEngine) return;
        setMemberEngine(motifIndex, motifEngine);
        if (![1, 2, 3, 4, 5].includes(motifMember.refinement)) motifMember.refinement = 1;
        update();
        wrap.querySelector('[data-member="' + motifIndex + '"][data-field="engine"]')?.focus({ preventScroll: true });
        return;
      }
      if (el.hasAttribute("data-rank-field")) {
        var memberIndex = el.dataset.member;
        var field = el.dataset.rankField;
        var member = state().party[memberIndex];
        var value = Number(el.value);
        if (field === "mindscape" && !/^[0-6]$/.test(el.value)) {
          window.ZZZApp.showNotice("心象映画は M0〜6 を選択してください。");
          return;
        }
        if (member[field] === value) return;
        member[field] = value;
        update();
        wrap.querySelector('[data-member="' + memberIndex + '"][data-rank-field="' + field +
          '"][value="' + value + '"]')?.focus({ preventScroll: true });
        return;
      }
      if (el.hasAttribute("data-clear-member")) {
        if (!window.confirm("このメンバーの編成をクリアしますか？")) return;
        var i = Number(el.getAttribute("data-clear-member"));
        clearMemberReferences(i);
        state().party[i] = { agent: "", mindscape: 0, engine: "", refinement: 1,
                             coreSkill: 7, discs: [], potential: "",
                             potentialStage: null,
                             statInputs: L.emptyStatInputs() };
        update();
      } else if (el.hasAttribute("data-add-disc")) {
        var mm = state().party[Number(el.getAttribute("data-add-disc"))];
        var total = mm.discs.reduce(function (s2, d) { return s2 + (Number(d.count) || 0); }, 0);
        if (mm.discs.length < 3 && total < 6) mm.discs.push({ set: "", count: 2 });
        update();
      } else if (el.hasAttribute("data-remove-disc")) {
        var parts = el.getAttribute("data-remove-disc").split(":");
        state().party[Number(parts[0])].discs.splice(Number(parts[1]), 1);
        update();
      }
    });
  }

  return { render: render, bind: bind, invalidateHrSelection: invalidateHrSelection };
})();
