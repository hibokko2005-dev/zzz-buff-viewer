
window.ZZZReference = (function () {
  "use strict";
  const title = "【参考資料・合計対象外】";
  const disclaimer = "仮定する出力は、選択中の攻撃への適用判定でも実hit IDでもありません。現行版・実機での適用、初撃・満了、派生、計算枠、参照時点は未確定です。";
  const sources = {
    クレタ: ["3.4 D/R21395382", "https://zzz.gachabase.net/agents/1101/koleda/release/3.4.0/21395382?lang=ja"],
    フーフー: ["3.4 D20966653 A20992092", "https://zzz.gachabase.net/agents/1391/ju-fufu/release/3.4.0/20966653?lang=jp"],
    悠真: ["3.1 D/A18626312", "https://zzz.gachabase.net/agents/1201/harumasa/release/3.1.0/18626312?lang=ja"],
    グレース: ["3.2 D/A19329161", "https://zzz.gachabase.net/agents/1181/grace/release/3.2.0/19329161?lang=ja"]
  };
  const definitions = [
    ["KO-003","クレタ",[35,35,35,35,35,35],"強化通常で溶炉昇温を消費後40秒、全員の与ダメージ。1・2重とも1回のみ。再発動で時間更新、重複加算なし"],
    ["FF-016","フーフー",[null,3,4.7,6.4,8.1,10],"虎の咆哮保持者の連携最終ダメージ。コアとの合成未確定"],
    ["FF-017","フーフー",[null,8,12,16,20,25],"虎の咆哮保持者の終結最終ダメージ。コアとの合成未確定"],
    ["HR-10","悠真",[null,4,6,8,10,12],"強化特殊・連携・終結で全霊12秒（再発動で時間更新、重複加算なし）。本人の攻撃力上昇。本人ATK参照時のみ"],
    ["HR-11","悠真",[null,5,7.5,10,12.5,15],"強化特殊・連携・終結で全霊12秒（再発動で時間更新、重複加算なし）。本人の飛天の弦・斬／追雷の直接電気耐性無視。連携・終結は発動のみ"],
    ["GR-4","グレース",[null,10,15,20,25,30],"電力消費で電力強化を得てから25秒（再発動で時間更新、重複加算なし）。本人の直接電気与ダメージ"]
  ];
  const outputs = {chain:"連携", ultimate:"終結", slash:"飛天の弦・斬", thunder:"追雷",
    other:"その他の直接攻撃", indirect:"派生・遅延・状態異常など"};
  const events = {
    クレタ:{one:"強化通常で1重消費", two:"強化通常で2重消費"},
    フーフー:{roar:"出力者が虎の咆哮を保持"},
    悠真:{ex:"本人の強化特殊", chain:"本人の連携", ultimate:"本人の終結"},
    グレース:{enhanced:"本人が電力消費＋電力強化取得", spent:"消費のみ確認", gained:"電力取得のみ確認（消費未確認）", unspent:"電力消費なしを確認"}
  };
  const labels = {off:"OFF", irrelevant:"対象外", unknown:"不明", insufficient:"資料不足", assumed:"仮定成立"};
  const stages = ["I","II","III","IV","V","VI"];

  function assess(id, member, pct, attack, fact, unique) {
    const unknown = reason => ["unknown",reason];
    const no = reason => ["irrelevant",reason];
    if (!unique) return unknown("発生元が重複");
    if (member.potential === "not_released") return ["off","未解放"];
    if (fact?.state === "off") return ["off","条件を明示OFF"];
    if (member.potential !== "released") return unknown("解放状況未設定");
    if (fact?.state !== "on") return unknown("条件未確認");
    if (attack && id.startsWith("FF") && attack.id !== (id === "FF-016" ? "chain" : "ultimate"))
      return attack.id === "indirect" ? unknown("派生未確認") : no("攻撃種が異なる");
    if (attack && (id.startsWith("HR") || id === "GR-4") && attack.owner !== attack.provider)
      return no("本人以外の出力");
    if (pct === undefined) return unknown("段階未指定・不正");
    if (pct === null) return ["insufficient","段階Iは記載不足"];
    if (!attack || !fact) return unknown("出力・条件の再指定が必要");
    if (attack.id === "indirect") return unknown("直接出力未確認");
    if (id === "HR-10" && attack.atk !== "self")
      return attack.atk === "other" ? no("本人ATK非参照") : unknown("ATK参照未確認");
    if (id === "HR-11" && !["slash","thunder"].includes(attack.id)) return no("対象技以外");
    if (["HR-11","GR-4"].includes(id) && attack.element !== "electric")
      return attack.element === "other" ? no("非電気") : unknown("電気属性未確認");
    if (!Object.hasOwn(events[member.agent], fact.event)) return unknown("発動条件未指定");
    if (fact.event === "gained") return unknown("電力取得のみ確認・消費未確認");
    if (fact.event === "unspent") return no("電力消費なし");
    if (fact.event === "spent") return unknown("電力強化取得未確認");
    if (fact.phase === "outside") return no("有効時間外");
    if (fact.phase !== "inside") return unknown("初撃・満了または順序不明");
    return ["assumed","明示した条件内のみ。実機未確認"];
  }

  function evaluate(party, view, provider, input) {
    const member = party[provider];
    if (!Number.isInteger(provider) || provider < 0 || provider > 2 || !member) return [];
    const a = input.attack;
    const valid = Number.isSafeInteger(view) && a?.view === view && a.explicit === true &&
      a.provider === provider && Number.isInteger(a.owner) && a.owner >= 0 && a.owner < 3 &&
      party[a.owner]?.agent && Object.hasOwn(outputs,a.id) &&
      (!["slash","thunder"].includes(a.id) || party[a.owner].agent === "悠真");
    const attack = valid ? a : null;
    const f = input.fact;
    const current = Number.isSafeInteger(view) && f?.view === view && f.provider === provider;

    const partialOff = f?.state === "off" && (a == null ||
      (a.view === view && a.provider === provider && a.explicit === true)) &&
      (a?.owner == null || (Number.isInteger(a.owner) && a.owner >= 0 && a.owner < 3 && party[a.owner]?.agent)) &&
      (!a?.id || Object.hasOwn(outputs,a.id)) && (a?.owner == null || !a?.id);
    const fact = current && (valid || partialOff) && f.owner === a?.owner && f.id === a?.id ? f : null;
    const unique = party.filter(m => m.agent === member.agent).length === 1;
    const stage = member.potential === "released" && Number.isInteger(input.stage) &&
      input.stage >= 1 && input.stage <= 6 ? input.stage : null;
    return definitions.filter(d => d[1] === member.agent).map(([id,agent,values,condition]) => {
      const pct = stage ? values[stage-1] : undefined;
      const [status,reason] = assess(id,member,pct,attack,fact,unique);
      const target = attack ? (a.owner+1) + "枠 " + party[a.owner].agent + "・" + outputs[a.id] : "出力未指定";
      const value = pct == null ? "値不明" : pct + "%";
      const text = agent + " " + id + " " + (stage ? stages[stage-1] : "段階不明") + " " + value +
        " ／ " + condition + " ／ " + target + " ／ " + labels[status] + "（" + reason + "）";
      return {id, pct:pct ?? null, status, text};
    });
  }

  let generation = 0;
  let sections = [];
  function reset(party) {
    generation++;
    sections = [];
    const host = document.getElementById("reference-only");
    host.replaceChildren();
    host.hidden = !party.some(m => Object.hasOwn(sources,m.agent));
    if (host.hidden) return;
    function add(parent, tag, text) {
      const node = document.createElement(tag);
      node.textContent = text;
      parent.append(node);
      return node;
    }
    add(host,"summary",title);
    add(host,"p",disclaimer + " 詳細設定で解放状況を指定してください。ここでの選択は保存されません。");
    party.forEach((m,provider) => {
      if (!Object.hasOwn(sources,m.agent)) return;
      const box = add(host,"fieldset","");
      box.dataset.reference = provider;
      add(box,"legend",m.agent);
      const fields = {};
      function select(key,label,choices) {
        const el = add(add(box,"label",label),"select","");
        el.dataset.ref = key;
        el.autocomplete = "off";
        el.add(new Option("未指定",""));
        for (const [value,name] of Object.entries(choices)) el.add(new Option(name,value));
        fields[key] = el;
      }
      const owners = {};
      party.forEach((p,i) => { if (p.agent) owners[i] = (i+1)+"枠 "+p.agent; });
      select("stage","参考段階",Object.fromEntries(stages.map((v,i)=>[i+1,v])));
      if (m.potentialStage != null) {
        fields.stage.value = String(m.potentialStage);
        fields.stage.disabled = true;
      }
      select("owner","出力者（受益者）",owners);
      select("id","仮定する出力",outputs);
      if (m.agent === "悠真") select("atk","攻撃力の参照",{self:"本人ATK",other:"本人ATK以外"});
      if (["悠真","グレース"].includes(m.agent)) select("element","出力属性",{electric:"電気",other:"電気以外"});
      select("state","条件",{off:"OFF",on:"ONと仮定"});
      select("event","発生元の条件",events[m.agent]);
      select("phase","有効時間",{inside:"時間内（境界を除く）",outside:"時間外",edge:"初撃・満了付近"});
      const result = add(box,"div","");
      result.setAttribute("aria-live","polite");
      const [rev,url] = sources[m.agent];
      const source = "GachaBase REL " + rev;
      const link = add(box,"a",source);
      link.href = url;
      link.rel = "noreferrer";
      link.target = "_blank";
      const section = {source, lines:[]};
      sections.push(section);
      let view = generation;
      function refresh() {
        const owner = fields.owner.value === "" ? null : Number(fields.owner.value);
        const binding = {view, provider, owner, id:fields.id.value};
        const rows = evaluate(party,view,provider,{
          stage:Number(fields.stage.value),
          attack:{...binding,explicit:true,atk:fields.atk?.value,element:fields.element?.value},
          fact:{...binding,state:fields.state.value,event:fields.event.value,phase:fields.phase.value}
        });
        result.replaceChildren();
        section.lines = rows.map(row => {
          add(result,"p",row.text).dataset.assessment = row.status;
          return row.text;
        });
      }
      box.onchange = e => {
        if (["stage","owner","id","atk","element"].includes(e.target.dataset.ref)) {
          view = ++generation;
          for (const key of ["state","event","phase"]) fields[key].value = "";
        }
        refresh();
      };
      refresh();
    });
  }

  function appendix() {
    return sections.length ? "\n\n" + [title,disclaimer,...sections.flatMap(s=>[...s.lines,s.source])].join("\n") : "";
  }
  return {reset,appendix,evaluate};
})();
