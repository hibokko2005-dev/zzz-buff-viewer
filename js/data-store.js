
window.ZZZDataStore = (function () {
  "use strict";
  var db = null;


  function load() {
    if (window.ZZZ_DB) {
      db = window.ZZZ_DB;
      return Promise.resolve(db);
    }
    return fetch("data/db.json")
      .then(function (r) {
        if (!r.ok) throw new Error("db.json の読み込みに失敗: " + r.status);
        return r.json();
      })
      .then(function (j) { db = j; return db; });
  }



  function getDB() { return db; }
  function allEffects() { return db ? db.effects.filter(function (e) { return !window.ZZZLogic.isDisplayExcludedEffect(e.effect_id); }) : []; }
  function effectsByCategory(cat) {
    return allEffects().filter(function (e) { return e.category === cat; });
  }
  function effectsByOwner(owner) {
    return allEffects().filter(function (e) { return e.owner === owner; });
  }
  function getEffect(effectId) {
    var found = allEffects().filter(function (e) { return e.effect_id === effectId; });
    return found.length ? found[0] : null;
  }
  function getEffectValues(effectId) {
    return (db && db.effect_values && db.effect_values[effectId]) || [];
  }
  function agents() { return db ? db.agents : []; }
  function agentNames() { return agents().map(function (a) { return a.name; }); }
  function engines() { return db ? db.engines : []; }
  function engineNames() { return engines().map(function (e) { return e.name; }); }

  var ENGINE_MOTIFS = [
    ["流麗なる星々の歌（Iridescent Starsong）", "ロビン"],
    ["夢幻の黒炎", "サンブリンガー"],
    ["罪捕らえる牢獄", "セヴェリアン", "セヴェリアン・ローウェル"],
    ["転生の炎翼", "フィオニー・レファエラ"],
    ["Crimson Moon Casket", "ロクシー", "ロクシー・イフリータ・プライス"],
    ["Crimson Thirst", "クラレッタ", "クラレッタ・フリンツ"],
    ["Knight's Extolment", "シグリッド", "シグリッド・ドゥ・ラズール"],
    ["Ode of Resurrected Wings", "レミエール・ダン"],
    ["Chief Sidekick", "ノルムー", "ノルムー・ホローウェル"],
    ["Sol Exuvia", "ピュロイス"],
    ["Joyau Dore", "ヴェリナ・エガード"],
    ["Starlight Rider Faceplate", "スターライト・ビリー"],
    ["Frostfall Sickle", "プロメイア"],
    ["Serpentine Seeker", "シーシィア"],
    ["Neon Fantasies", "南宮羽"],
    ["Angel in the Shell", "アリア"],
    ["Thoughtbop", "千夏"],
    ["Half-Sugar Bunny（甘さ控えめ雪うさぎ）", "ザオ", "照"],
    ["Cloudcleave Radiance", "瞬光", "葉瞬光"],
    ["Wrathful Vajra", "盤岳"],
    ["Yesterday Calls", "ダイアリン"],
    ["Kraken's Cradle", "イドリー", "イドリー・マーフィー"],
    ["Grill O'Wisp", "狛野真斗"],
    ["Dreamlit Hearth", "リュシア"],
    ["Bellicose Blaze", "オルペウス", "オルペウス＆鬼火"],
    ["Cordis Germina", "シード"],
    ["Practiced Perfection", "アリス", "アリス・タイムフィールド"],
    ["Metanukimorphosis", "柚葉", "浮波柚葉"],
    ["Roaring Fur-nace", "フーフー", "橘福福"],
    ["Tremor Trigram Vessel", "潘引壺"],
    ["Qingming Birdcage", "イーシェン", "儀玄"],
    ["Myriad Eclipse", "ヒューゴ", "ヒューゴ・ヴラド"],
    ["Flight of Fancy", "ビビアン"],
    ["Spectral Gaze", "トリガー"],
    ["Box Cutter", "プルクラ", "プルクラ・フェリーニ"],
    ["Severed Innocence", "0号・アンビー"],
    ["Heartstring Nocturne", "イヴリン", "イヴリン・シェヴァリエ"],
    ["Elegant Vanity（優美のヴァニティ）", "アストラ・ヤオ"],
    ["Zanshin Herb Case", "悠真", "浅羽悠真"],
    ["Hailstorm Shrine", "星見雅"],
    ["Blazing Laurel（炎心の桂冠）", "ライト"],
    ["Timeweaver（刻流の賢者）", "柳", "月城柳"],
    ["Flamemaker Shaker（バーニング・シェイカー）", "バーニス・ホワイト"],
    ["Tusks of Fury（猛進するキバ）", "シーザー・キング", "シーザー"],
    ["Peacekeeper - Specialized", "セス", "セス・ローウェル"],
    ["Sharpened Stinger（磨き抜かれた切っ先）", "ジェーン", "ジェーン・ドゥ"],
    ["Ice-Jade Teapot（玉壺青氷）", "青衣"],
    ["Roaring Ride", "パイパー", "パイパー・ウィール"],
    ["Kaboom the Cannon", "ルーシー", "ルシアーナ・デ・モンテフィーノ"],
    ["Riot Suppressor Mark VI（サプレッサーVI型）", "朱鳶"],
    ["Weeping Cradle（啜り泣くゆりかご）", "リナ", "アレクサンドリナ・セバスチャン"],
    ["Deep Sea Visitor（ディープシー・ビジター）", "エレン", "エレン・ジョー"],
    ["Fusion Compiler（複合コンパイラ）", "グレース", "グレース・ハワード"],
    ["The Restrained（拘縛されし者）", "ライカン", "フォン・ライカン"],
    ["Hellfire Gears（燃獄ギア）", "クレタ", "クレタ・ベロボーグ"],
    ["The Brimstone（ブリムストーン）", "11号"],
    ["Steel Cushion（鋼の肉球）", "猫又", "猫宮又奈"],
    ["Bashful Demon（恥じらう悪面）", "蒼角"],
    ["Big Cylinder", "ベン", "ベン・ビガー"],
    ["Drill Rig - Red Axis", "アンドー", "アンドー・イワノフ"],
    ["Starlight Engine Replica", "ビリー", "ビリー・キッド"],
    ["Housekeeper", "カリン", "カリン・ウィクス"],
    ["The Vault（ザ・ボールト）", "ニコ・デマラ"],
    ["Demara Battery Mark II", "アンビー", "アンビー・デマラ"]
  ];
  var motifLabels = new Map(ENGINE_MOTIFS.map(function (entry) {
    return [entry[0], entry[2] || entry[1]];
  }));

  function engineMotif(agent) {
    var matches = ENGINE_MOTIFS.filter(function (entry) { return entry[1] === agent; });
    return matches.length === 1 && engineNames().includes(matches[0][0]) ? matches[0][0] : "";
  }

  function engineLabel(internal) {
    var name = displayName("w_engine", internal);
    var agent = motifLabels.get(internal);
    return agent ? name + "（" + agent + "）" : name;
  }
  function discs() { return db ? db.discs : []; }
  function discNames() { return discs().map(function (d) { return d.name; }); }
  function sources() { return db ? db.sources : []; }
  function unresolved() { return db ? db.unresolved : []; }
  function coverage() { return db ? db.coverage : []; }
  function meta() { return db ? db.meta : {}; }


  function displayName(kind, internal) {
    if (!internal) return "";
    var list = kind === "agent" ? agents() : kind === "w_engine" ? engines() : discs();
    for (var i = 0; i < list.length; i++) {
      if (list[i].name === internal) return list[i].name_ja || list[i].name;
    }
    var map = (db && db.display_names && db.display_names[kind]) || {};
    var info = map[internal];
    return (info && info.name_ja) || internal;
  }

  function resolveName(kind, text) {
    if (!text) return "";
    var t = String(text).trim();
    if (!t) return "";
    var list = kind === "agent" ? agents() : kind === "w_engine" ? engines() : discs();
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      if (it.name === t || it.name_ja === t || (it.name_en && it.name_en === t) ||
          (kind === "w_engine" && engineLabel(it.name) === t)) return it.name;
    }
    return "";
  }

  return {
    load: load, getDB: getDB, allEffects: allEffects,
    effectsByCategory: effectsByCategory, effectsByOwner: effectsByOwner,
    getEffect: getEffect, getEffectValues: getEffectValues,
    agents: agents, agentNames: agentNames,
    engines: engines, engineNames: engineNames, engineLabel: engineLabel, engineMotif: engineMotif,
    discs: discs, discNames: discNames,
    sources: sources, unresolved: unresolved, coverage: coverage, meta: meta,
    displayName: displayName, resolveName: resolveName
  };
})();
