
window.ZZZApp = (function () {
  "use strict";
  var STATE_VERSION = 5; // Phase 3-B.2: 手動バフの計算区分・指定メンバー、メンバーの agentLevel を追加
  var KEY = "zzz-combat-lab-state-v4";
  var KEY_V3 = "zzz-combat-lab-state-v3";
  var KEY_V2 = "zzz-combat-lab-state-v2";
  var PARTIES_KEY = "zzz-combat-lab-parties-v1";

  function defaultMember() {
    var m = { agent: "", mindscape: 0, engine: "", refinement: 1,
             coreSkill: 7, discs: [],


             potential: "",


             potentialStage: null,


             agentLevel: null };

    m.statInputs = window.ZZZLogic ? window.ZZZLogic.emptyStatInputs() : null;
    return m;
  }
  function defaultState() {
    return {
      version: STATE_VERSION,
      party: [defaultMember(), defaultMember(), defaultMember()],

      instances: {},


      abilityOverrides: {},




      combatConditions: { activeMember: null, stateHolders: {}, selectedTargets: {} },
      specialStates: {},
      damageSelections: {},
      manualEffects: [],

      display: { showSource: false, showDetails: false },

      enemy: window.ZZZLogic ? window.ZZZLogic.emptyEnemyInputs() : null,
      catalog: {
        ownerType: "agent", owner: "", query: "", sourceType: "",
        refinement: 1, skillLevel: 12, coreSkill: 7,
        showExcluded: false, showConditions: false,

        reverse: false, targetStat: "", targetType: ""
      }
    };
  }


  function validParty(data) {
    return Array.isArray(data?.party) && data.party.length >= 1 && data.party.length <= 3 &&
      Array.from(data.party).every(m => m && typeof m === "object" && !Array.isArray(m) &&
        window.ZZZLogic.memberSkillLevel(m) !== null);
  }

  var transientOutputs = new Set(["REL21395382/1201/thunder", "REL21395382/1201/zanshin",
    "REL21395382/1201/flowers"]);

  function persistentSelections(map) {
    if (!map || typeof map !== "object" || Array.isArray(map)) return map;
    var entries = Object.entries(map).filter(function (entry) {
      return !transientOutputs.has(entry[1]?.key) && !transientOutputs.has(entry[1]);
    });
    return entries.length === Object.keys(map).length ? map : Object.fromEntries(entries);
  }

  function normalizeState(parsed) {
    var d = defaultState();
    if (!parsed || typeof parsed !== "object") return d;
    Object.keys(d).forEach(function (k) {
      if (parsed[k] !== undefined) d[k] = parsed[k];
    });
    if (!Array.isArray(d.party)) d.party = defaultState().party;
    d.party = d.party.map(function (m) {
      var dm = defaultMember();
      if (m && typeof m === "object") {
        Object.keys(dm).forEach(function (k) {
          if (m[k] !== undefined) dm[k] = m[k];
        });
      }
      if (Object.hasOwn(m, "skillLevel")) dm.skillLevel = m.skillLevel;
      if (Object.hasOwn(m, "skillLevelMode")) dm.skillLevelMode = m.skillLevelMode;
      if (dm.potential !== "released" && dm.potential !== "not_released") dm.potential = "";
      if (Object.hasOwn(m, "skillLevel")) dm.skillLevel = m.skillLevel;
      if (Object.hasOwn(m, "skillLevelMode")) dm.skillLevelMode = m.skillLevelMode;
      if (dm.potential !== "released" || !Number.isInteger(dm.potentialStage) ||
          dm.potentialStage < 1 || dm.potentialStage > 6) dm.potentialStage = null;
      dm.discs = Array.isArray(dm.discs) ? dm.discs.filter(function (disc) {
        return disc && typeof disc === "object" && !Array.isArray(disc);
      }) : [];

      if (!dm.statInputs || typeof dm.statInputs !== "object" || !dm.statInputs.total || !dm.statInputs.base) {
        dm.statInputs = window.ZZZLogic ? window.ZZZLogic.emptyStatInputs() : null;
      }
      return dm;
    });
    if (!d.enemy || typeof d.enemy !== "object") {
      d.enemy = window.ZZZLogic ? window.ZZZLogic.emptyEnemyInputs() : null;
    }


    if (!d.catalog || typeof d.catalog !== "object") {
      d.catalog = defaultState().catalog;
    } else {
      var dc = defaultState().catalog;
      Object.keys(dc).forEach(function (k) {
        if (d.catalog[k] === undefined) d.catalog[k] = dc[k];
      });
    }
    while (d.party.length < 3) d.party.push(defaultMember());
    d.party = d.party.slice(0, 3);
    if (!d.instances || typeof d.instances !== "object") d.instances = {};
    if (!d.abilityOverrides || typeof d.abilityOverrides !== "object") d.abilityOverrides = {};
    if (!d.combatConditions || typeof d.combatConditions !== "object" || Array.isArray(d.combatConditions)) {
      d.combatConditions = { activeMember: null, stateHolders: {}, selectedTargets: {} };
    }
    var conditions = d.combatConditions;
    function occupied(index) {
      return Number.isInteger(index) && !!d.party[index]?.agent;
    }
    conditions.activeMember = occupied(conditions.activeMember) ? conditions.activeMember : null;
    conditions.stateHolders = Object.fromEntries(Object.entries(conditions.stateHolders || {})
      .filter(function (entry) { return Array.isArray(entry[1]); })
      .map(function (entry) { return [entry[0], entry[1].filter(occupied)]; }));
    conditions.selectedTargets = Object.fromEntries(Object.entries(conditions.selectedTargets || {})
      .filter(function (entry) {
        var sender = /^([0-2]):.+$/.exec(entry[0]);
        return occupied(entry[1]) && !!sender && occupied(Number(sender[1]));
      }));
    if (!d.display || typeof d.display !== "object") {
      d.display = { showSource: false, showDetails: false };
    }
    if (!Array.isArray(d.manualEffects)) d.manualEffects = [];
    d.manualEffects = d.manualEffects.filter(function (effect) {
      return effect && typeof effect === "object" && !Array.isArray(effect);
    });
    d.manualEffects.forEach(function (effect) {
      var receiver = effect.targetMemberIndex;
      if (typeof receiver === "string" && /^[0-2]$/.test(receiver)) receiver = Number(receiver);
      if (receiver != null) effect.targetMemberIndex = occupied(receiver) ? receiver : null;
    });
    if (!d.damageSelections || typeof d.damageSelections !== "object" || Array.isArray(d.damageSelections)) {
      d.damageSelections = {};
    }
    d.damageSelections = persistentSelections(d.damageSelections);
    var silverStarKey = window.ZZZLogic.SILVER_STAR_ATTACK_KEY;
    var hasSilverStarProvider = d.party.some(function (member) { return member.agent === "0号・アンビー"; });
    Object.entries(d.damageSelections).forEach(function (entry) {
      var saved = entry[1];
      if (saved?.key !== silverStarKey) return;
      if (!hasSilverStarProvider || !d.party.some(function (member) { return member.agent === entry[0]; })) {
        delete d.damageSelections[entry[0]];
      } else if (saved.silverStar !== true && saved.silverStar !== false) {
        delete saved.silverStar;
      }
    });


    d.version = STATE_VERSION;
    return d;
  }

  var state = defaultState();
  var storageBlocked = false;
  try {
    const storedKey = [KEY, KEY_V3, KEY_V2].find(k => localStorage.getItem(k) != null);
    const saved = storedKey ? localStorage.getItem(storedKey) : null;
    if (saved !== null) {
      const parsed = JSON.parse(saved);
      if (!validParty(parsed)) throw new Error("Invalid stored party");
      var clean = persistentSelections(parsed.damageSelections);

      var repaired = clean === parsed.damageSelections ? null :
        JSON.stringify(Object.assign({}, parsed, { damageSelections: clean }));
      state = normalizeState(parsed);
      if (repaired !== null) localStorage.setItem(storedKey, repaired);
    }
  } catch (error) {
    storageBlocked = true;
    console.warn("保存データを読み込めないため上書きを停止しました。", error.name);
  }

  var committed = JSON.stringify(state);
  function persist(next) {
    if (storageBlocked || !validParty(next)) {
      showNotice("保存データまたは心象・スキルレベルを確認してください。上書きを停止しました。");
      return false;
    }
    try {
      const selections = persistentSelections(next.damageSelections);
      const serialized = JSON.stringify(Object.assign({}, next, { damageSelections: selections }));
      localStorage.setItem(KEY, serialized);
      next.damageSelections = selections;
      committed = serialized;
      return true;
    } catch (error) {
      showNotice("保存に失敗したため変更を取り消しました。");
      return false;
    }
  }

  function save() {
    if (persist(state)) return true;
    Object.assign(state, JSON.parse(committed));
    return false;
  }

  function reconcileSelections(state) {
    var invalidAbloom = state.party.filter(function (member) {
      var key = state.damageSelections[member.agent]?.key;
      return typeof key === "string" && key.startsWith("狂咲:") &&
        !window.ZZZLogic.anomalyAttackOptions(window.ZZZDataStore.getDB(), member.agent, member.mindscape,
          member.potential, member.potentialStage).some(function (option) {
          return option[0] === "狂咲" && key === "狂咲:狂咲ダメージ:" + option[1];
        });
    });
    invalidAbloom.forEach(function (member) {
      state.damageSelections[member.agent] = { key: "unselected" };
    });
    if (invalidAbloom.length) showNotice("解放条件を満たさない狂咲の選択を解除しました（" +
      invalidAbloom.map(function (member) { return member.agent; }).join("、") + "）。");
  }

  function update() {
    reconcileSelections(state);
    var saved = save();
    window.ZZZParty.render();
    return saved;
  }


  function resetAdjustments() {
    state.instances = {};
    state.abilityOverrides = {};
    state.specialStates = {};
    state.combatConditions = { activeMember: null, stateHolders: {}, selectedTargets: {} };
    update();
  }


  var noticeTimer;
  function showNotice(msg) {
    var el = document.getElementById("party-notice");
    if (!el) return;
    clearTimeout(noticeTimer);
    el.textContent = msg || "";
    el.classList.toggle("notice-visible", !!msg);
    if (msg) noticeTimer = setTimeout(function () { el.classList.remove("notice-visible"); }, 6000);
  }


  function loadParties() {
    try {
      var raw = localStorage.getItem(PARTIES_KEY);
      var obj = raw === null ? {} : JSON.parse(raw);
      if (!obj || typeof obj !== "object" || Array.isArray(obj)) throw new Error("Invalid presets");
      return obj;
    } catch (error) {
      showNotice("保存編成を読み込めません。上書きしません。");
      return null;
    }
  }
  function storeParties(obj) {
    try {
      Object.values(obj).forEach(function (preset) {
        if (preset?.damageSelections) preset.damageSelections = persistentSelections(preset.damageSelections);
      });
      localStorage.setItem(PARTIES_KEY, JSON.stringify(obj));
      return true;
    } catch (e) {
      showNotice("保存編成の更新に失敗しました。");
      return false;
    }
  }
  function snapshotParty() {
    return JSON.parse(JSON.stringify({
      party: state.party, instances: state.instances,
      abilityOverrides: state.abilityOverrides,
      combatConditions: state.combatConditions,
      specialStates: state.specialStates, manualEffects: state.manualEffects,
      enemy: state.enemy, damageSelections: persistentSelections(state.damageSelections)
    }));
  }
  function applyPartySnapshot(snap) {
    if (!validParty(snap)) return false;
    var n = normalizeState({
      party: snap.party, instances: snap.instances || {},
      abilityOverrides: snap.abilityOverrides || {},
      combatConditions: snap.combatConditions || { activeMember: null, stateHolders: {}, selectedTargets: {} },
      specialStates: snap.specialStates || {}, manualEffects: snap.manualEffects || [],
      enemy: snap.enemy, catalog: { ...state.catalog }, damageSelections: snap.damageSelections
    });
    n.display = state.display;

    if (typeof snap.attackChoice === "string" && snap.attackChoice.includes("技未指定")) {
      n.damageSelections = Object.fromEntries(n.party.filter(function (member) {
        return !!member.agent;
      }).map(function (member) { return [member.agent, { key: "unselected" }]; }));
    }
    reconcileSelections(n);
    if (!persist(n)) return false;
    window.ZZZParty.invalidateHrSelection?.();
    Object.assign(state, n);
    window.ZZZParty.render();
    return true;
  }
  function listPartyNames() { return Object.keys(loadParties() || {}).sort(); }
  function saveParty(name) {
    if (!name || !validParty(state)) return false;
    var all = loadParties();
    if (!all || name === "__proto__") return false;
    all[name] = snapshotParty();
    return storeParties(all);
  }
  function loadParty(name) {
    var all = loadParties();
    if (!all || !Object.hasOwn(all, name)) return false;
    return applyPartySnapshot(all[name]);
  }
  function deleteParty(name) {
    var all = loadParties();
    if (!all || !Object.hasOwn(all, name)) return false;
    delete all[name];
    return storeParties(all);
  }


  function exportJSON() {
    return JSON.stringify({
      format: "zzz-combat-lab-party", version: STATE_VERSION,
      valueConvention: "ratio", // 割合は内部 ratio（小数）で保存する（v2 / v3 共通）
      exportedAt: new Date().toISOString(),
      data: snapshotParty()
    }, null, 2);
  }
  function importJSON(text, confirmReplace) {
    var parsed;
    try { parsed = JSON.parse(text); } catch (e) { return { ok: false, error: "JSON の解析に失敗しました" }; }


    var snap = parsed && parsed.data ? parsed.data : parsed;
    if ((parsed?.version != null && ![2, 3, 4, STATE_VERSION].includes(parsed.version)) ||
        (parsed?.format && parsed.format !== "zzz-combat-lab-party")) {
      return { ok: false, error: "対応していない保存形式です" };
    }
    if (!snap || !Array.isArray(snap.party) || snap.party.some(function (member) {
      return !member || typeof member !== "object" || Array.isArray(member);
    })) {
      return { ok: false, error: "編成データ（party 配列）が見つかりません" };
    }
    if (!validParty(snap)) return { ok: false, error: "心象・スキルレベルまたは編成が不正です。" };
    if (confirmReplace && !window.confirm("現在の編成を読み込んだJSONで置き換えますか？")) {
      return { ok: false, cancelled: true };
    }
    var saved = applyPartySnapshot(snap);
    return saved ? { ok: true, saved: true } : { ok: false, saved: false, error: "編成を保存できませんでした。" };
  }

  function fillDatalists() {
    var DS = window.ZZZDataStore;
    function fill(id, names) {
      var el = document.getElementById(id);
      if (el) el.innerHTML = names.map(function (n) {
        return '<option value="' + window.ZZZUI.esc(n) + '"></option>';
      }).join("");
    }
    fill("dl-agents", DS.agentNames());
    fill("dl-engines", Array.from(new Set(DS.engineNames().map(DS.engineLabel))));
    fill("dl-discs", DS.discNames());
  }

  function bindTabs() {
    document.querySelectorAll("[data-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var target = btn.getAttribute("data-tab");
        document.querySelectorAll("[data-tab]").forEach(function (b) {
          b.classList.toggle("tab-active", b === btn);
        });
        document.querySelectorAll(".tab-panel").forEach(function (p) {
          p.hidden = p.id !== "panel-" + target;
        });
        if (target === "catalog") window.ZZZCatalog.render();
      });
    });
  }

  function init() {
    var status = document.getElementById("load-status");
    var retry = document.getElementById("retry-load");
    var version = document.getElementById("data-version");
    var appVersion = document.querySelector("main").dataset.appVersion;
    var env = document.getElementById("shared-preview-notice") ? "共有GAS" :
      typeof google !== "undefined" ? "本人限定GAS" : "静的版";
    var loading = false;

    function load() {
      if (loading) return;
      loading = true;
      retry.hidden = true;
      status.textContent = "データを読み込んでいます…";
      version.textContent = "アプリ " + appVersion + " ／ DB 未取得 ／ " + env;
      window.ZZZDataStore.load().then(function (db) {
        var dbVersion = db.meta?.data_version || "不明";
        version.textContent = "アプリ " + appVersion + " ／ DB " + dbVersion +
          " ／ DB更新日 " + (db.meta?.updated_at || db.meta?.updated_date || "未記録") + " ／ " + env;
        if (dbVersion !== appVersion) {
          status.textContent = "HTML・DBのバージョン不一致。集計を停止しました。";
          return;
        }
        status.textContent = "";
        fillDatalists();
        window.ZZZParty.bind();
        window.ZZZCatalog.bind();
        bindTabs();
        window.ZZZParty.render();
        window.ZZZCatalog.render();
        if (storageBlocked) showNotice("保存データを読み込めません。元の保存値を保護しています。");
      }).catch(function (err) {
        var mismatch = err.message.includes("バージョン不一致");
        status.textContent = mismatch ? err.message + "。集計を停止しました。" :
          "データを取得できませんでした。" + err.message;
        retry.hidden = mismatch;
      }).finally(function () { loading = false; });
    }

    retry.addEventListener("click", load);
    load();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  return {
    state: state, save: save, update: update, showNotice: showNotice,
    resetAdjustments: resetAdjustments,
    listPartyNames: listPartyNames, saveParty: saveParty,
    loadParty: loadParty, deleteParty: deleteParty,
    exportJSON: exportJSON, importJSON: importJSON
  };
})();
