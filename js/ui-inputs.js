
window.ZZZInputs = (function () {
  "use strict";
  var DS = window.ZZZDataStore, L = window.ZZZLogic, UI = window.ZZZUI;
  var esc = UI.esc;

  function state() { return window.ZZZApp.state; }
  function saveOnly() { window.ZZZApp.save(); }
  function numOrNull(v) {
    if (v === "" || v === null || v === undefined) return null;
    var n = Number(v);
    return isNaN(n) ? null : n;
  }

  function isRatioUnit(unit) { return unit === "ratio" || unit === "%"; }
  function inputDisplayValue(value, kindOrUnit) {
    if (value === null || value === undefined || value === "") return null;
    if (kindOrUnit === "ratio" || isRatioUnit(kindOrUnit)) return L.ratioToPercent(Number(value));
    return value;
  }
  function inputStoredValue(raw, kindOrUnit) {
    if (kindOrUnit === "ratio" || isRatioUnit(kindOrUnit)) return L.percentToRatio(raw);
    return numOrNull(raw);
  }
  function defByKey(key) {
    var found = null;
    L.STAT_INPUT_DEFS.forEach(function (d) { if (d.key === key) found = d; });
    return found;
  }
  function fmtVal(v, kind) {
    if (v === null || v === undefined) return null;
    return kind === "ratio" ? L.formatValue(v, "ratio") : L.formatValue(v, "");
  }


  function statInputsOf(m) {
    if (!m.statInputs) m.statInputs = L.emptyStatInputs();
    return m.statInputs;
  }
  function statNumberInput(attrs, value, step) {
    return '<input type="number" step="' + (step || "any") + '" value="' +
      (value === null || value === undefined ? "" : value) + '" ' + attrs + '>';
  }
  function unitSelect(attrs, current) {
    var opts = ["", "ratio", "Pt"];
    var labels = { "": "単位", "ratio": "ratio（割合）", "Pt": "Pt（固定値）" };
    var h = '<select ' + attrs + '>';
    opts.forEach(function (u) {
      h += '<option value="' + u + '"' + (current === u ? " selected" : "") + ">" + labels[u] + "</option>";
    });
    return h + "</select>";
  }
  function namedStatRow(prefix, obj) {
    return '<input type="text" placeholder="項目名（例：攻撃力）" value="' + esc(obj.name || "") + '" data-' + prefix + '-name>' +
      statNumberInput('data-' + prefix + '-value placeholder="値"', inputDisplayValue(obj.value, obj.unit)) +
      unitSelect('data-' + prefix + '-unit', obj.unit || "");
  }

  function renderStatPanel() {
    var wrap = document.getElementById("stat-panel");
    if (!wrap) return;
    var html = "<h3>ステータス入力（手動）</h3>" +

      '<details class="advanced-inputs"><summary>詳細入力を開く（基礎ステータスはバフ量・発動条件の判定には通常不要です）</summary>' +
      '<p class="cond-note">全キャラ分の基礎ステータス調査は行っていないため、必要な値は手動で入力してください。' +
      "未入力の項目は「未入力」のまま扱い、0 として計算しません。" +
      "「装備効果込みで直接入力」と「基礎＋音動機＋ディスクの個別入力」はモードが分かれており、両方の値は混ざりません。" +
      "異常マスタリー（Anomaly Proficiency）と異常掌握（Anomaly Mastery）は別のステータスです。</p>";
    state().party.forEach(function (m, i) {
      var si = statInputsOf(m);
      html += '<details class="stat-member"' + (m.agent ? " open" : "") + '><summary>メンバー' + (i + 1) +
        (m.agent ? "：" + esc(m.agent) : "（未選択）") + " のステータス入力</summary>";
      html += '<div class="stat-mode"><span class="fld-label">入力モード</span>' +
        '<label><input type="radio" name="stat-mode-' + i + '" value="total" data-stat-mode="' + i + '"' +
        (si.mode === "total" ? " checked" : "") + "> 装備効果込みのステータスを直接入力</label>" +
        '<label><input type="radio" name="stat-mode-' + i + '" value="components" data-stat-mode="' + i + '"' +
        (si.mode !== "total" ? " checked" : "") + "> 基礎＋装備を個別に入力して組み立てる</label></div>";
      html += '<label class="fld"><span>エージェントレベル</span>' +
        statNumberInput('data-stat-level="' + i + '" min="1" max="60"', si.level, "1") + "</label>";

      if (si.mode === "total") {
        html += '<div class="stat-grid">';
        L.STAT_INPUT_DEFS.forEach(function (d) {
          html += '<label class="fld"><span>' + esc(d.label) + (d.en ? "（" + d.en + "）" : "") +
            (d.kind === "ratio" ? " ※百分率で入力（30 と入力すると 30%）" : "") + "</span>" +
            statNumberInput('data-stat-total="' + i + ":" + d.key + '"', inputDisplayValue(si.total[d.key], d.kind)) + "</label>";
        });
        html += "</div>";
      } else {
        html += '<h5>基礎ステータス（素の値）</h5><div class="stat-grid">';
        L.STAT_INPUT_DEFS.forEach(function (d) {
          html += '<label class="fld"><span>' + esc(d.label) + (d.en ? "（" + d.en + "）" : "") +
            (d.kind === "ratio" ? " ※百分率で入力（30 と入力すると 30%）" : "") + "</span>" +
            statNumberInput('data-stat-base="' + i + ":" + d.key + '"', inputDisplayValue(si.base[d.key], d.kind)) + "</label>";
        });
        html += "</div>";
        html += '<h5>音動機</h5><div class="stat-grid">' +
          '<label class="fld"><span>音動機の基礎攻撃力</span>' +
          statNumberInput('data-stat-engatk="' + i + '"', si.engineBaseAtk) + "</label>" +
          '<div class="fld"><span>音動機の上級ステータス</span><div class="named-row">' +
          namedStatRow("stat-engadv-" + i, si.engineAdvanced) + "</div></div></div>";
        html += "<h5>ドライバディスク（6枚分）</h5>";
        si.discs.forEach(function (disc, di) {
          html += '<div class="disc-input"><span class="fld-label">ディスク' + (di + 1) + ' メイン</span>' +
            '<div class="named-row">' + namedStatRow("stat-disc-" + i + "-" + di + "-main", disc.main) + "</div>";
          disc.subs.forEach(function (sub, sj) {
            html += '<span class="fld-label">サブ' + (sj + 1) + '</span><div class="named-row">' +
              namedStatRow("stat-disc-" + i + "-" + di + "-sub" + sj, sub) + "</div>";
          });
          html += "</div>";
        });
      }
      html += "</details>";
    });
    html += "</details>";
    wrap.innerHTML = html;
  }


  function renderEnemyPanel() {
    var wrap = document.getElementById("enemy-panel");
    if (!wrap) return;
    var s = state();
    if (!s.enemy) s.enemy = L.emptyEnemyInputs();
    var e = s.enemy;
    var html = "<h3>敵・外部条件（手動入力）</h3>" +

      '<details class="advanced-inputs"><summary>詳細入力を開く（敵防御力・耐性はバフ量・発動条件の判定には通常不要です）</summary>' +
      '<p class="cond-note">敵・ステージのデータベース化は行いません。すべて手動入力です。未入力は「未入力」のまま扱い、0 として扱いません。' +
      "ステージ固有バフ（危局強襲戦など）は下の欄に自由に追加できます。編成全体への外部バフ・デバフは「外部バフ・デバフの手動追加」（戦闘条件設定）も利用できます。</p>";
    html += '<div class="cond-grid">' +
      '<label class="fld"><span>敵防御力</span>' + statNumberInput('data-enemy="defense"', e.defense) + "</label>" +
      '<label class="fld"><span>基礎ブレイク弱体倍率（百分率で入力）</span>' + statNumberInput('data-enemy="staggerMultiplier"', inputDisplayValue(e.staggerMultiplier, "ratio")) + "</label>" +
      '<label class="fld"><span>ブレイク状態</span><select data-enemy-state>' +
      '<option value="unset"' + (e.staggerState === "unset" ? " selected" : "") + ">未設定</option>" +
      '<option value="staggered"' + (e.staggerState === "staggered" ? " selected" : "") + ">ブレイク中</option>" +
      '<option value="normal"' + (e.staggerState === "normal" ? " selected" : "") + ">通常（ブレイクしていない）</option>" +
      "</select></label></div>";
    html += "<h4>属性別耐性（百分率で入力。例：20 と入力すると 20%）</h4><div class=\"cond-grid\">";
    L.ENEMY_ATTRIBUTES.forEach(function (a) {
      html += '<label class="fld"><span>' + esc(a) + "耐性</span>" +
        statNumberInput('data-enemy-res="' + esc(a) + '"', inputDisplayValue(e.resistances[a], "ratio")) + "</label>";
    });
    html += "</div><h4>ステージ固有バフ</h4>";
    (e.stageBuffs || []).forEach(function (b, bi) {
      html += '<div class="stage-row">' +
        '<input type="text" placeholder="名称（例：危局強襲戦バフ）" value="' + esc(b.name || "") + '" data-stage="' + bi + ':name">' +
        statNumberInput('data-stage="' + bi + ':value" placeholder="値"', inputDisplayValue(b.value, b.unit)) +
        '<input type="text" placeholder="単位（ratio のとき値は % で入力）" value="' + esc(b.unit || "") + '" data-stage="' + bi + ':unit">' +
        '<input type="text" placeholder="備考" value="' + esc(b.note || "") + '" data-stage="' + bi + ':note">' +
        '<button type="button" class="btn btn-small" data-stage-remove="' + bi + '">削除</button></div>';
    });
    html += '<button type="button" class="btn btn-small" id="stage-add">＋ ステージ固有バフを追加</button>';
    html += "</details>";
    wrap.innerHTML = html;
  }


  function entryLine(x) {
    var val;
    if (x.value !== null && x.value !== undefined) val = L.formatValue(x.value, x.unit);
    else if (x.coefficient !== null && x.coefficient !== undefined) {
      val = "係数 " + L.formatValue(x.coefficient, x.coefficientUnit) +
        (x.max_value !== null && x.max_value !== undefined

          ? "／上限 " + L.formatValue(x.max_value, x.max_value_unit || null) : "") +
        "（参照型・最終効果量ではない）";
    } else if (x.candidateValue !== null && x.candidateValue !== undefined) {
      val = "参考値 " + L.formatValue(x.candidateValue, x.unit) + "（未確定のため確定集計外）";
    } else val = "数値未取得";
    var q = x.qualityLevel ? ' <span class="badge badge-q">' + esc(x.qualityLevel) + "</span>" : "";
    var src = x.source && x.source.source_name ? ' <span class="toggle-owner">出典: ' + esc(x.source.source_name) + "</span>" : "";
    var reason = x.reason ? ' <span class="toggle-owner">（' + esc(x.reason) + "）</span>" : "";

    var conflict = x.stackConflict ? ' <span class="toggle-owner">（重複制限グループで競合：解決規則が未確認のため合算しない）</span>' : "";
    return '<li>' + esc(x.effect_name || x.effect_id) +
      (x.target_stat ? "： " + esc(x.target_stat) + " " + esc(val) : "： " + esc(val)) + q + src + reason + conflict + "</li>";
  }
  function groupBlock(title, list) {
    if (!list.length) return "";
    return "<h5>" + title + "（" + list.length + '件）</h5><ul class="result-list">' +
      list.map(entryLine).join("") + "</ul>";
  }



  function flagNotes(g) {
    var notes = [];
    if (g.flags.assumedActivation) notes.push("発動仮定を含む");
    if (g.flags.maxAssumed) notes.push("最大値仮定を含む");
    if (g.flags.manualValue) notes.push("手動追加を含む");
    if (g.flags.qualityLevels && g.flags.qualityLevels.length) {
      notes.push("品質: " + g.flags.qualityLevels.join("・"));
    }
    return notes.length ? ' <span class="toggle-owner">（' + esc(notes.join(" / ")) + "）</span>" : "";
  }
  function totalsSection(res, mi) {
    if (!res) return "";
    var store = mi === "enemy" ? res.enemy : res.members[mi];
    if (!store) return "";
    var html = "";
    var totalGroups = store.groups.filter(function (g) { return g.total !== null; });
    if (totalGroups.length) {
      html += '<div class="card-fields">';
      totalGroups.forEach(function (g) {
        html += '<div class="card-field"><span class="card-field-label">' +
          esc(g.label) + (g.scope ? "［" + esc(g.scope) + "］" : "") + "</span><span>" +
          esc(L.formatValue(g.total, g.unit) || "") + flagNotes(g) + "</span></div>";
      });
      html += "</div>";
    } else {
      html += '<p class="cond-note">集計できる確定済みのバフはありません。</p>';
    }
    var separateItems = [];
    store.groups.forEach(function (g) {
      g.items.forEach(function (it) {
        if (it.separate) separateItems.push({ g: g, it: it });
      });
    });
    if (separateItems.length) {
      html += '<p class="cond-note">個別表示の効果（合算しない）: ' +
        separateItems.map(function (x) {
          return esc(x.it.effect_name || x.it.effect_id || "") + " " +
            esc(L.formatValue(x.it.value, x.it.unit) || "");
        }).join(" / ") + "</p>";
    }
    if (mi !== "enemy" && store.uncertainCount) {
      html += '<p class="cond-note">このメンバーへの適用が未確定の効果: ' + store.uncertainCount +
        "件（合計には含めていません）</p>";
    }
    return html;
  }
  function heldBackSection(res) {
    if (!res || !res.heldBack.length) return "";
    var html = '<section class="result-card"><h4>合算保留の効果（重複制限）</h4>' +
      '<p class="cond-note">重複制限グループの解決規則が未確認のため、合計に含めていない効果です。</p><ul class="result-list">';
    res.heldBack.forEach(function (h) {
      var who = h.recipient === "enemy" ? "敵"
        : "メンバー" + (Number(h.recipient) + 1);
      html += "<li>" + esc(h.entry.effect_name || h.entry.effect_id || "") + "（" + who +
        "）: " + esc(L.formatValue(h.entry.value, h.entry.unit) || "") +
        ' <span class="toggle-owner">' + esc(h.note || "") + "</span></li>";
    });
    return html + "</ul></section>";
  }

  function renderResults() {
    var wrap = document.getElementById("result-panel");
    if (!wrap) return;
    var db = DS.getDB();
    if (!db) return;
    var s = state();
    var view = L.buildResultView(db, s.party, s.instances, {
      manualEffects: s.manualEffects, enemy: s.enemy,

      abilityOverrides: s.abilityOverrides || {}, combatConditions: s.combatConditions
    });
    var html = "<h3>集計結果</h3>" +
      '<p class="summary-line">バフ・デバフの効果量の合計は集計処理（aggregateStats）で算出しています。' +
      "合計に基礎ステータスは含めず、ダメージ計算も行いません。未確定の効果と、重複制限の解決規則が" +
      "未確認の競合（合算保留）は合計に含めていません。最大値仮定・発動仮定・手動追加を含む合計には" +
      "その旨を表示します。発生元別の内訳は各メンバーの詳細で確認できます。</p>";


    var en = view.enemy;
    var resParts = L.ENEMY_ATTRIBUTES.filter(function (a) { return en.resistances[a] !== null; })
      .map(function (a) { return a + " " + L.formatValue(en.resistances[a], "ratio"); });
    html += '<section class="result-card"><h4>敵・外部条件</h4><div class="card-fields">' +
      '<div class="card-field"><span class="card-field-label">敵防御力</span><span>' + (en.defense === null ? "未入力" : en.defense) + "</span></div>" +
      '<div class="card-field"><span class="card-field-label">属性別耐性</span><span>' + (resParts.length ? esc(resParts.join(" / ")) : "未入力") + "</span></div>" +
      '<div class="card-field"><span class="card-field-label">基礎ブレイク弱体倍率</span><span>' + (en.staggerMultiplier === null ? "未入力" : L.formatValue(en.staggerMultiplier, "ratio")) + "</span></div>" +
      '<div class="card-field"><span class="card-field-label">ブレイク状態</span><span>' +
      (en.staggerState === "staggered" ? "ブレイク中" : en.staggerState === "normal" ? "通常" : "未設定") + "</span></div>" +
      '<div class="card-field"><span class="card-field-label">ステージ固有バフ</span><span>' +
      (en.stageBuffs.length ? en.stageBuffs.map(function (b) {
        return esc(b.name) + (b.value !== null ? " " + esc(L.formatValue(b.value, b.unit) || "") : "");
      }).join(" / ") : "なし") + "</span></div></div></section>";

    view.members.forEach(function (mv) {
      var hasInput = Object.keys(mv.statSummary.stats).some(function (k) { return mv.statSummary.stats[k].total !== null; });
      if (!mv.agent && !hasInput) return;
      html += '<section class="result-card"><h4>メンバー' + (mv.memberIndex + 1) +
        (mv.agent ? "：" + esc(mv.agent) : "") + "</h4>";
      html += "<h5>戦闘開始前ステータス（入力値の内訳合計）</h5>";
      if (!hasInput) {
        html += '<p class="cond-note">ステータス入力がありません（未入力は 0 として扱いません）。</p>';
      } else {
        html += '<div class="card-fields">';
        L.STAT_INPUT_DEFS.forEach(function (d) {
          var st = mv.statSummary.stats[d.key];
          var parts = st.parts.map(function (p) { return p.source + " " + fmtVal(p.value, d.kind); }).join(" + ");
          html += '<div class="card-field"><span class="card-field-label">' + esc(st.label) + "</span><span>" +
            (st.total === null ? "未入力" : esc(fmtVal(st.total, d.kind)) +
              (st.parts.length > 1 ? ' <span class="toggle-owner">（' + esc(parts) + "）</span>" : "")) + "</span></div>";
        });
        html += "</div>";
        mv.statSummary.unmatched.forEach(function (u) {
          html += '<p class="cond-note">合算できなかった入力: ' + esc(u.source) + "「" + esc(u.name) + "」" +
            esc(u.value) + " " + esc(u.unit) + "（項目名または単位の種別が定義と一致しません）</p>";
        });
      }
      html += "<h5>バフ合計（集計処理）</h5>" + totalsSection(view.engineResult, mv.memberIndex);
      html += groupBlock("自己バフ内訳（自身・音動機・ディスク・心象映画）", mv.ownBuffs);
      html += groupBlock("味方バフ内訳", mv.allyBuffs);
      html += groupBlock("敵デバフ内訳", mv.enemyDebuffs);
      html += groupBlock("適用中の特殊効果", mv.specialEffects);
      html += groupBlock("未確定の効果", mv.uncertain);
      html += groupBlock("集計対象外の効果", mv.excluded);
      html += "</section>";
    });

    if (view.engineResult && view.engineResult.enemy.groups.length) {
      html += '<section class="result-card"><h4>敵へのデバフ合計（集計処理）</h4>' +
        totalsSection(view.engineResult, "enemy") + "</section>";
    }
    html += heldBackSection(view.engineResult);

    if (view.agg && L.summarizeAggregationByCategory) {
      var summary = L.summarizeAggregationByCategory(view.agg);
      var catHtml = '<section class="result-card"><h4>集計用データ内訳（表示区分別・確定分のみ）</h4>' +
        '<p class="cond-note">確定済みエントリを、適用が確定した対象ごとに表示区分で整理した一覧です。' +
        "合計値は上の「バフ合計（集計処理）」で算出しています。未確定の効果はこの内訳には含めていません。" +
        "重複制限グループで競合する対象への適用は「合算保留」と表示します。</p>";
      var anyCat = false;
      Object.keys(summary.members).forEach(function (miKey) {
        var mi = Number(miKey);
        var ms = summary.members[miKey];
        if (!ms.categories.length && !ms.uncertainCount) return;
        anyCat = true;
        var agent = (s.party[mi] && s.party[mi].agent) || "";
        catHtml += "<h5>メンバー" + (mi + 1) + (agent ? "：" + esc(agent) : "") + "</h5>";
        ms.categories.forEach(function (cg) {
          catHtml += '<div class="card-field"><span class="card-field-label">' + esc(cg.category) +
            "（" + cg.entries.length + '件）</span></div><ul class="result-list">';
          cg.entries.forEach(function (item) {
            var x = item.entry;
            var val = (x.value !== null && x.value !== undefined) ? L.formatValue(x.value, x.unit) : "数値未取得";
            catHtml += "<li>" + esc(x.effect_name || x.effect_id) + "： " + esc(val) +
              ' <span class="toggle-owner">発生元: ' + esc(x.owner || "") + "</span>" +
              (item.conflict ? ' <span class="toggle-owner">（合算保留：重複制限の解決規則が未確認）</span>' : "") +
              "</li>";
          });
          catHtml += "</ul>";
        });
        if (ms.uncertainCount) {
          catHtml += '<p class="cond-note">このメンバーへの適用が未確定の効果: ' + ms.uncertainCount +
            "件（上の確定内訳には含めていません）</p>";
        }
      });
      if (summary.enemy.categories.length) {
        anyCat = true;
        catHtml += "<h5>敵へのデバフ（確定分）</h5>";
        summary.enemy.categories.forEach(function (cg) {
          catHtml += '<div class="card-field"><span class="card-field-label">' + esc(cg.category) +
            "（" + cg.entries.length + '件）</span></div><ul class="result-list">';
          cg.entries.forEach(function (item) {
            var x = item.entry;
            var val = (x.value !== null && x.value !== undefined) ? L.formatValue(x.value, x.unit) : "数値未取得";
            catHtml += "<li>" + esc(x.effect_name || x.effect_id) + "： " + esc(val) +
              ' <span class="toggle-owner">発生元: ' + esc(x.owner || "") + "</span>" +
              (item.conflict ? ' <span class="toggle-owner">（合算保留：重複制限の解決規則が未確認）</span>' : "") +
              "</li>";
          });
          catHtml += "</ul>";
        });
      }
      if (!anyCat) {
        catHtml += '<p class="cond-note">確定済みのエントリはまだありません。</p>';
      }
      catHtml += "</section>";
      html += catHtml;
    }
    if (view.warnings.length) {
      html += '<p class="cond-note">警告: ' + view.warnings.map(esc).join(" / ") + "</p>";
    }
    wrap.innerHTML = html;
  }

  function renderAll() {
    renderStatPanel();
    renderEnemyPanel();
    renderResults();
  }


  function bind() {
    var statWrap = document.getElementById("stat-panel");
    var enemyWrap = document.getElementById("enemy-panel");
    if (statWrap) {
      statWrap.addEventListener("change", function (ev) {
        var el = ev.target;
        var s = state();
        function member(i) { return s.party[i]; }
        if (el.hasAttribute("data-stat-mode")) {
          var mi = Number(el.getAttribute("data-stat-mode"));
          statInputsOf(member(mi)).mode = el.value;
          window.ZZZApp.update();
          return;
        }
        if (el.hasAttribute("data-stat-level")) {
          statInputsOf(member(Number(el.getAttribute("data-stat-level")))).level = numOrNull(el.value);
          saveOnly(); renderResults(); return;
        }
        [["data-stat-total", "total"], ["data-stat-base", "base"]].forEach(function (pair) {
          if (el.hasAttribute(pair[0])) {
            var parts = el.getAttribute(pair[0]).split(":");
            var def = defByKey(parts[1]);

            statInputsOf(member(Number(parts[0])))[pair[1]][parts[1]] =
              inputStoredValue(el.value, def ? def.kind : "flat");
            saveOnly(); renderResults();
          }
        });
        if (el.hasAttribute("data-stat-engatk")) {
          statInputsOf(member(Number(el.getAttribute("data-stat-engatk")))).engineBaseAtk = numOrNull(el.value);
          saveOnly(); renderResults(); return;
        }
        var mEng = el.getAttributeNames().join(" ").match(/data-stat-engadv-(\d+)-(name|value|unit)/);

        for (var ai = 0; ai < 3; ai++) {
          ["name", "value", "unit"].forEach(function (f) {
            var attr = "data-stat-engadv-" + ai + "-" + f;
            if (el.hasAttribute(attr)) {
              var siE = statInputsOf(member(ai));
              siE.engineAdvanced[f] = f === "value"
                ? inputStoredValue(el.value, siE.engineAdvanced.unit) : el.value;
              saveOnly(); renderResults();
            }
          });
        }
        void mEng;

        el.getAttributeNames().forEach(function (attr) {
          var mm = attr.match(/^data-stat-disc-(\d+)-(\d+)-(main|sub(\d+))-(name|value|unit)$/);
          if (!mm) return;
          var si = statInputsOf(member(Number(mm[1])));
          var disc = si.discs[Number(mm[2])];
          var target = mm[3] === "main" ? disc.main : disc.subs[Number(mm[4])];
          target[mm[5]] = mm[5] === "value"
            ? inputStoredValue(el.value, target.unit) : el.value;
          saveOnly(); renderResults();
        });
      });
    }
    if (enemyWrap) {
      enemyWrap.addEventListener("change", function (ev) {
        var el = ev.target;
        var s = state();
        if (!s.enemy) s.enemy = L.emptyEnemyInputs();
        if (el.hasAttribute("data-enemy")) {
          var ekey = el.getAttribute("data-enemy");

          s.enemy[ekey] = ekey === "staggerMultiplier" ? L.percentToRatio(el.value) : numOrNull(el.value);
          saveOnly(); renderResults(); return;
        }
        if (el.hasAttribute("data-enemy-res")) {
          s.enemy.resistances[el.getAttribute("data-enemy-res")] = L.percentToRatio(el.value);
          saveOnly(); renderResults(); return;
        }
        if (el.hasAttribute("data-enemy-state")) {
          s.enemy.staggerState = el.value;
          saveOnly(); renderResults(); return;
        }
        if (el.hasAttribute("data-stage")) {
          var parts = el.getAttribute("data-stage").split(":");
          var b = s.enemy.stageBuffs[Number(parts[0])];
          if (b) {

            b[parts[1]] = parts[1] === "value" && isRatioUnit(b.unit)
              ? L.percentToRatio(el.value) : el.value;
            saveOnly(); renderResults();
          }
        }
      });
      enemyWrap.addEventListener("click", function (ev) {
        var el = ev.target;
        var s = state();
        if (!s.enemy) s.enemy = L.emptyEnemyInputs();
        if (el.id === "stage-add") {
          s.enemy.stageBuffs.push({ name: "", value: null, unit: "", note: "" });
          saveOnly(); renderEnemyPanel(); renderResults();
        } else if (el.hasAttribute("data-stage-remove")) {
          s.enemy.stageBuffs.splice(Number(el.getAttribute("data-stage-remove")), 1);
          saveOnly(); renderEnemyPanel(); renderResults();
        }
      });
    }
  }

  return { renderAll: renderAll, renderStatPanel: renderStatPanel,
           renderEnemyPanel: renderEnemyPanel, renderResults: renderResults, bind: bind };
})();
