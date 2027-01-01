
window.ZZZUI = (function () {
  "use strict";
  var L = window.ZZZLogic;


  function ownerDisplayName(e) {
    var DS = window.ZZZDataStore;
    if (!DS || !e || !e.owner) return (e && e.owner) || "-";
    var kind = e.category === "w_engine" ? "w_engine" : e.category === "disc" ? "disc" : null;
    if (!kind) return e.owner;
    return DS.displayName(kind, e.owner);
  }

  function sourceTypeLabel(type, unlock) {
    if (!L.isValid(type)) return "";
    if (type === "ポテンシャル覚醒") return "ポテンシャル解放";
    var stage = String(unlock);
    if (!/^[1-6]$/.test(stage)) return type;
    if (type === "心象映画") return type + " M" + stage;

    return type === "追加能力" ? "心象映画 M" + stage + "・" + type : type;
  }

  function effectLabel(e) {
    if (L.isValid(e.effect_name)) return e.effect_name;
    var owner = ownerDisplayName(e);
    return L.isValid(e.target_stat) ? owner + " — " + e.target_stat : owner + "の効果";
  }

  function esc(s) {
    if (s === null || s === undefined) return "";
    return String(s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function field(label, value) {
    if (!L.isValid(value)) return "";
    return '<div class="card-field"><span class="card-field-label">' + esc(label) +
      '</span><span class="card-field-value">' + esc(value) + "</span></div>";
  }

  function catalogEffectLabel(e) {
    var label = effectLabel(e);
    if (!L.isValid(e.damage_scope) || /不明|未確定/.test(e.damage_scope)) return label;
    return label.replace(/(?:特定|指定)(?:の)?(?:スキル|攻撃|技)/g, function () {
      return "「" + e.damage_scope.replace(/(?:^|／)[^:：／]+[:：]/g, function (prefix) {
        return prefix.startsWith("／") ? "／" : "";
      }) + "」";
    });
  }

  function numericText(text) {
    return esc(text).replace(/[+−-]?[0-9]+(?:[.,][0-9]+)*(?: ?Pt|%)/g,
      function (amount) { return '<span class="numeric-token">' + amount + '</span>'; });
  }

  function renderEffectCard(e, opts) {
    var resolved = L.resolveDisplayValue(e, Object.assign({}, opts.ctx, { values: opts.values }));

    var valueState = e.category === "excluded" || e.quality_level === "Q0" ? "除外" :
      e.effect_id === "R-1-BASE-COMPARISON" ? "参考値（適用保留）" :
      e.value_type === "unknown" || resolved.kind === "unknown" ? "未確定" :
      resolved.kind === "reference" ? "参照型（条件付き）" : "登録値あり";
    var reverseDetails = opts.reverse ?
      field("効果ID", e.effect_id) +
      field("計算区分", e.calculation_category) +
      field("対象属性", e.target_attribute) +
      field("単位", e.unit === "ratio" ? "%" : e.unit) +
      field("解放条件", Number(e.required_mindscape) > 0 ? "M" + e.required_mindscape : (e.source_type || "未取得")) +
      field("段階・参照", resolved.note) +
      field("根拠の状態", e.verification_status || "未確定") : "";
    return '<article class="effect-card"><header class="card-head"><h4 class="card-title">' +
      esc(catalogEffectLabel(e)) + '</h4><span class="card-value">' + numericText(resolved.text) +
      '<span class="card-value-state">' + esc(valueState) + '</span></span></header><details><summary>詳細</summary>' +
      field("発動元", (e.source_type === "ポテンシャル覚醒" || sourceTypeLabel(e.source_type, e.required_mindscape).startsWith("心象映画"))
        ? [ownerDisplayName(e), sourceTypeLabel(e.source_type, e.required_mindscape),
           e.source_type === "ポテンシャル覚醒" ? effectLabel(e) : L.isValid(e.source_name) ? e.source_name : ""].filter(Boolean).join("・")
        : ownerDisplayName(e)) +
      field("適用対象", L.isValid(e.target) ? e.target : "未確定") +
      field("適用範囲", L.isValid(e.damage_scope) ? e.damage_scope : (opts.reverse ? "登録なし" : "")) +
      field("発動条件", e.trigger || (opts.reverse ? "未取得" : "")) + reverseDetails +
      (L.isNum(e.max_stacks) && e.max_stacks > 0 ? field("重数", String(e.max_stacks)) : "") +
      '</details></article>';
  }

  return { esc: esc, ownerDisplayName: ownerDisplayName, sourceTypeLabel: sourceTypeLabel, effectLabel: effectLabel,
           renderEffectCard: renderEffectCard };
})();
