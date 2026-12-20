import React from "react";

const ink = "var(--text-primary)";
const muted = "var(--text-muted)";
const line = "var(--graph-edge)";
const surface = "var(--bg-surface)";
const subtle = "var(--bg-subtle)";
const accent = "var(--accent-text)";
const accentSoft = "var(--accent-soft)";

type Props = { slug: string; className?: string };

export function DomainVisual({ slug, className = "" }: Props) {
  const arrowId = `domain-arrow-${slug}`;
  const common = (
    <defs>
      <marker id={arrowId} markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
        <path d="M0,0 L7,3.5 L0,7" fill="none" stroke={accent} strokeWidth="1.2" />
      </marker>
      <pattern id={`grid-${slug}`} width="18" height="18" patternUnits="userSpaceOnUse">
        <path d="M18 0H0V18" fill="none" stroke={line} strokeWidth="0.6" opacity=".52" />
      </pattern>
    </defs>
  );

  let art: React.ReactNode;
  switch (slug) {
    case "math":
      art = <>
        <rect x="18" y="12" width="168" height="126" rx="7" fill={`url(#grid-${slug})`} stroke={line} />
        <path d="M35 111H169M50 127V25" stroke={muted} strokeWidth="1" />
        <path d="M50 105L135 44" stroke={accent} strokeWidth="2.2" markerEnd={`url(#${arrowId})`} />
        <path d="M50 105C76 106 78 74 99 73S125 48 155 40" fill="none" stroke={ink} strokeWidth="1.8" />
        <circle cx="50" cy="105" r="3.5" fill={accent} /><circle cx="135" cy="44" r="3.5" fill={accent} />
        <text x="199" y="44" fill={muted} fontSize="10" fontFamily="monospace">v ∈ R²</text>
        <text x="199" y="66" fill={ink} fontSize="11" fontFamily="monospace">Ax = b</text>
        <text x="199" y="88" fill={muted} fontSize="10" fontFamily="monospace">∇L(θ)</text>
        <path d="M196 103H330" stroke={line} />
        <text x="199" y="122" fill={accent} fontSize="10" fontFamily="monospace">geometry · optimization</text>
      </>;
      break;
    case "ml":
      art = <>
        <path d="M22 128H194M34 138V20" stroke={line} />
        {[[55,104],[68,90],[81,112],[96,96],[108,84],[127,77],[148,65],[169,56]].map(([x,y], i) => <circle key={i} cx={x} cy={y} r="3.5" fill={i < 4 ? muted : accent} />)}
        {[[55,45],[76,58],[94,48],[113,61],[138,39],[158,47],[177,33]].map(([x,y], i) => <circle key={i} cx={x} cy={y} r="3.5" fill={i < 3 ? accent : muted} />)}
        <path d="M43 116L183 31" stroke={accent} strokeWidth="2" strokeDasharray="5 4" />
        <text x="218" y="39" fill={ink} fontSize="11" fontFamily="monospace">decision boundary</text>
        <text x="218" y="59" fill={muted} fontSize="10">classification</text>
        <path d="M218 73H330" stroke={line} />
        <circle cx="224" cy="91" r="4" fill={muted} /><text x="236" y="95" fill={muted} fontSize="10">class 0 · points</text>
        <circle cx="224" cy="112" r="4" fill={accent} /><text x="236" y="116" fill={muted} fontSize="10">class 1 · points</text>
        <text x="218" y="137" fill={accent} fontSize="10" fontFamily="monospace">loss → generalization</text>
      </>;
      break;
    case "dl": {
      const layers = [[48, 50, 82, 114], [112, 40, 65, 90, 115, 140], [183, 50, 82, 114], [255, 66, 98]];
      const nodes: { x: number; y: number }[] = [];
      layers.forEach((ys, li) => ys.slice(1).forEach((y) => nodes.push({ x: ys[0], y })));
      art = <>
        {layers.slice(0, -1).flatMap((layer, li) => layer.slice(1).flatMap((y1, i) => layers[li + 1].slice(1).map((y2, j) => <path key={`${li}-${i}-${j}`} d={`M${layer[0]+7} ${y1}L${layers[li+1][0]-7} ${y2}`} stroke={line} strokeWidth=".8" opacity=".68" />)))}
        {nodes.map((n, i) => <circle key={i} cx={n.x} cy={n.y} r="5.5" fill={i % 5 === 0 ? accentSoft : surface} stroke={i % 5 === 0 ? accent : line} strokeWidth="1.2" />)}
        <path d="M276 82H315" stroke={accent} strokeWidth="1.5" markerEnd={`url(#${arrowId})`} />
        <text x="18" y="16" fill={muted} fontSize="9">input</text><text x="92" y="16" fill={muted} fontSize="9">hidden layers</text><text x="244" y="16" fill={muted} fontSize="9">output</text>
        <text x="288" y="105" fill={accent} fontSize="9" fontFamily="monospace">ŷ</text>
      </>;
      break;
    }
    case "llm":
      art = <>
        <text x="18" y="23" fill={muted} fontSize="9" fontFamily="monospace">TOKEN IDS</text>
        {[0,1,2,3].map((i) => <g key={i}><rect x={18+i*39} y="32" width="31" height="22" rx="3" fill={i === 1 ? accentSoft : subtle} stroke={i === 1 ? accent : line} /><text x={33+i*39} y="47" fill={ink} fontSize="8" textAnchor="middle">{["The","AI","▁is","…"][i]}</text></g>)}
        <path d="M22 68H164" stroke={line} markerEnd={`url(#${arrowId})`} />
        <text x="18" y="87" fill={muted} fontSize="9" fontFamily="monospace">Q · K · V</text>
        {[0,1,2,3].flatMap((r) => [0,1,2,3].map((c) => <rect key={`${r}-${c}`} x={19+c*13} y={94+r*10} width="10" height="7" rx="1" fill={(r+c)%4 === 1 ? accent : line} opacity={(r+c)%4 === 1 ? .9 : .58} />))}
        <path d="M86 115H127" stroke={accent} markerEnd={`url(#${arrowId})`} />
        <rect x="139" y="73" width="75" height="58" rx="5" fill={surface} stroke={line} />
        <text x="176" y="91" fill={ink} fontSize="9" textAnchor="middle">Transformer</text>
        <text x="176" y="106" fill={muted} fontSize="8" textAnchor="middle">Attention + MLP</text>
        <text x="176" y="120" fill={accent} fontSize="8" textAnchor="middle">× N blocks</text>
        <path d="M215 101H246" stroke={accent} markerEnd={`url(#${arrowId})`} />
        {[0,1,2,3].map((i) => <rect key={i} x={258+i*18} y={88+(i%2)*13} width="14" height="25" rx="3" fill={i===0?accentSoft:subtle} stroke={i===0?accent:line} />)}
        <text x="257" y="130" fill={muted} fontSize="8">next-token distribution</text>
      </>;
      break;
    case "training":
      art = <>
        <text x="18" y="25" fill={muted} fontSize="9" fontFamily="monospace">W₀ frozen</text>
        <rect x="20" y="34" width="74" height="88" rx="4" fill={`url(#grid-${slug})`} stroke={line} />
        <path d="M20 34L94 122M94 34L20 122" stroke={line} opacity=".5" />
        <path d="M106 78H135" stroke={accent} markerEnd={`url(#${arrowId})`} />
        <rect x="149" y="37" width="35" height="82" rx="3" fill={accentSoft} stroke={accent} />
        <text x="166" y="30" fill={accent} fontSize="9" textAnchor="middle">A · d×r</text>
        <text x="166" y="83" fill={ink} fontSize="10" textAnchor="middle">rank r</text>
        <path d="M192 78H216" stroke={accent} markerEnd={`url(#${arrowId})`} />
        <rect x="228" y="55" width="72" height="35" rx="3" fill={subtle} stroke={line} />
        <text x="264" y="49" fill={muted} fontSize="9" textAnchor="middle">B · r×d</text>
        <text x="264" y="77" fill={ink} fontSize="10" textAnchor="middle">ΔW = BA</text>
        <path d="M301 78H327" stroke={accent} markerEnd={`url(#${arrowId})`} />
        <text x="230" y="111" fill={muted} fontSize="9" fontFamily="monospace">trainable: r(d₁+d₂)</text>
        <text x="230" y="128" fill={accent} fontSize="9">base weights stay frozen</text>
      </>;
      break;
    case "prompt":
      art = <>
        <rect x="19" y="19" width="158" height="116" rx="6" fill={surface} stroke={line} />
        <path d="M19 37H177" stroke={line} />
        <circle cx="31" cy="28" r="2.3" fill={line} /><circle cx="39" cy="28" r="2.3" fill={line} /><circle cx="47" cy="28" r="2.3" fill={line} />
        <text x="30" y="54" fill={accent} fontSize="9" fontFamily="monospace">SYSTEM</text>
        <path d="M30 61H159M30 68H145" stroke={line} strokeWidth="2" />
        <text x="30" y="84" fill={muted} fontSize="9" fontFamily="monospace">CONTEXT</text>
        <path d="M30 91H161M30 98H137M30 105H150" stroke={line} strokeWidth="2" />
        <rect x="30" y="114" width="59" height="12" rx="2" fill={accentSoft} /><text x="34" y="123" fill={accent} fontSize="8">USER INPUT</text>
        <path d="M190 78H222" stroke={accent} markerEnd={`url(#${arrowId})`} />
        <circle cx="258" cy="78" r="32" fill={subtle} stroke={line} />
        <circle cx="258" cy="78" r="20" fill="none" stroke={accent} strokeWidth="1.4" />
        <path d="M248 78H268M258 68V88" stroke={accent} />
        <text x="258" y="126" fill={muted} fontSize="9" textAnchor="middle">context window</text>
        <path d="M291 78H326" stroke={line} markerEnd={`url(#${arrowId})`} />
        <text x="296" y="66" fill={ink} fontSize="8">guardrails</text>
      </>;
      break;
    case "rag":
      art = <>
        <rect x="17" y="35" width="43" height="63" rx="4" fill={surface} stroke={line} />
        <path d="M25 48H51M25 56H48M25 64H51M25 72H42" stroke={line} strokeWidth="2" />
        <text x="38" y="112" fill={muted} fontSize="8" textAnchor="middle">documents</text>
        <path d="M63 66H84" stroke={accent} markerEnd={`url(#${arrowId})`} />
        {[0,1,2].map((i) => <rect key={i} x="91" y={36+i*24} width="48" height="16" rx="3" fill={i === 1 ? accentSoft : subtle} stroke={i === 1 ? accent : line} />)}
        <text x="114" y="117" fill={muted} fontSize="8" textAnchor="middle">chunks + vectors</text>
        <path d="M142 66H163" stroke={accent} markerEnd={`url(#${arrowId})`} />
        <circle cx="185" cy="67" r="20" fill={subtle} stroke={line} /><text x="185" y="70" fill={ink} fontSize="8" textAnchor="middle">retrieve</text>
        <path d="M207 66H228" stroke={accent} markerEnd={`url(#${arrowId})`} />
        <rect x="235" y="47" width="45" height="38" rx="4" fill={surface} stroke={line} /><text x="257" y="64" fill={ink} fontSize="8" textAnchor="middle">rerank</text><text x="257" y="76" fill={muted} fontSize="7" textAnchor="middle">RRF / CE</text>
        <path d="M282 66H303" stroke={accent} markerEnd={`url(#${arrowId})`} />
        <rect x="309" y="44" width="37" height="44" rx="5" fill={accentSoft} stroke={accent} /><text x="327" y="63" fill={ink} fontSize="8" textAnchor="middle">LLM</text><text x="327" y="75" fill={muted} fontSize="7" textAnchor="middle">answer</text>
        <path d="M185 89V127H327V91" fill="none" stroke={line} strokeDasharray="3 3" />
        <text x="250" y="139" fill={muted} fontSize="8" textAnchor="middle">grounded context + citations</text>
      </>;
      break;
    case "agent":
      art = <>
        <path d="M176 77L71 38M184 68L280 37M174 88L78 124M187 92L286 123" stroke={line} strokeWidth="1.3" />
        <rect x="133" y="50" width="82" height="55" rx="8" fill={accentSoft} stroke={accent} strokeWidth="1.5" />
        <text x="174" y="73" fill={ink} fontSize="11" fontWeight="600" textAnchor="middle">Agent loop</text>
        <text x="174" y="89" fill={muted} fontSize="8" textAnchor="middle">plan · act · observe</text>
        <rect x="24" y="20" width="91" height="35" rx="5" fill={surface} stroke={line} /><text x="69" y="42" fill={ink} fontSize="10" textAnchor="middle">Tools / MCP</text>
        <rect x="240" y="20" width="94" height="35" rx="5" fill={surface} stroke={line} /><text x="287" y="42" fill={ink} fontSize="10" textAnchor="middle">Skills</text>
        <rect x="26" y="108" width="92" height="35" rx="5" fill={surface} stroke={line} /><text x="72" y="130" fill={ink} fontSize="10" textAnchor="middle">Memory</text>
        <rect x="241" y="108" width="94" height="35" rx="5" fill={surface} stroke={line} /><text x="288" y="130" fill={ink} fontSize="10" textAnchor="middle">Human approval</text>
        <circle cx="175" cy="77" r="3" fill={accent} />
      </>;
      break;
    case "mcp":
      art = <>
        <rect x="20" y="42" width="76" height="60" rx="7" fill={surface} stroke={line} />
        <text x="58" y="65" fill={ink} fontSize="10" textAnchor="middle">MCP Host</text><text x="58" y="82" fill={muted} fontSize="8" textAnchor="middle">AI application</text>
        <path d="M98 58H142" stroke={accent} markerEnd={`url(#${arrowId})`} /><path d="M142 85H99" stroke={line} markerEnd={`url(#${arrowId})`} />
        <text x="120" y="51" fill={muted} fontSize="7" textAnchor="middle">JSON-RPC</text>
        <rect x="146" y="42" width="76" height="60" rx="7" fill={accentSoft} stroke={accent} />
        <text x="184" y="65" fill={ink} fontSize="10" textAnchor="middle">Client</text><text x="184" y="82" fill={muted} fontSize="8" textAnchor="middle">capability bridge</text>
        <path d="M224 58H266" stroke={accent} markerEnd={`url(#${arrowId})`} /><path d="M266 85H225" stroke={line} markerEnd={`url(#${arrowId})`} />
        <rect x="270" y="42" width="76" height="60" rx="7" fill={surface} stroke={line} />
        <text x="308" y="65" fill={ink} fontSize="10" textAnchor="middle">Server</text><text x="308" y="82" fill={muted} fontSize="8" textAnchor="middle">Tools · Resources</text>
        <text x="183" y="128" fill={accent} fontSize="9" textAnchor="middle">discover → call → structured result</text>
      </>;
      break;
    case "nl2sql":
      art = <>
        <rect x="15" y="37" width="70" height="58" rx="6" fill={surface} stroke={line} />
        <text x="50" y="58" fill={muted} fontSize="8" textAnchor="middle">QUESTION</text><text x="50" y="77" fill={ink} fontSize="9" textAnchor="middle">「本月收入？」</text>
        <path d="M88 66H115" stroke={accent} markerEnd={`url(#${arrowId})`} />
        <rect x="120" y="27" width="75" height="77" rx="5" fill={subtle} stroke={line} />
        <text x="157" y="43" fill={ink} fontSize="9" textAnchor="middle">Schema link</text>
        <path d="M133 52H181M133 61H173M133 70H178M133 79H166" stroke={line} strokeWidth="2" />
        <text x="157" y="95" fill={muted} fontSize="8" textAnchor="middle">tables · metrics</text>
        <path d="M198 66H225" stroke={accent} markerEnd={`url(#${arrowId})`} />
        <rect x="230" y="37" width="58" height="58" rx="5" fill={surface} stroke={line} />
        <text x="259" y="62" fill={accent} fontSize="9" fontFamily="monospace" textAnchor="middle">SELECT</text><text x="259" y="77" fill={ink} fontSize="8" fontFamily="monospace" textAnchor="middle">SUM(...)</text>
        <path d="M291 66H316" stroke={accent} markerEnd={`url(#${arrowId})`} />
        <rect x="319" y="45" width="31" height="42" rx="4" fill={accentSoft} stroke={accent} /><path d="M325 58H344M325 66H344M325 74H344" stroke={line} />
        <text x="260" y="119" fill={muted} fontSize="8" textAnchor="middle">AST validation · read-only</text>
      </>;
      break;
    case "multimodal":
      art = <>
        <rect x="18" y="20" width="74" height="25" rx="5" fill={surface} stroke={line} /><text x="55" y="37" fill={ink} fontSize="9" textAnchor="middle">T  text tokens</text>
        <rect x="18" y="53" width="74" height="25" rx="5" fill={surface} stroke={line} /><rect x="25" y="59" width="13" height="13" fill={accentSoft} stroke={accent} /><text x="63" y="69" fill={ink} fontSize="9" textAnchor="middle">image patches</text>
        <rect x="18" y="86" width="74" height="25" rx="5" fill={surface} stroke={line} /><path d="M25 99q4-9 8 0t8 0t8 0" fill="none" stroke={accent} /><text x="69" y="103" fill={ink} fontSize="8" textAnchor="middle">audio frames</text>
        <rect x="18" y="119" width="74" height="25" rx="5" fill={surface} stroke={line} /><rect x="25" y="125" width="20" height="13" rx="2" fill={subtle} stroke={line} /><text x="72" y="135" fill={ink} fontSize="8" textAnchor="middle">video frames</text>
        <path d="M95 33C142 33 132 63 164 75M95 66H164M95 99C142 99 132 88 164 78M95 132C142 132 132 97 164 80" fill="none" stroke={line} />
        <circle cx="199" cy="77" r="34" fill={accentSoft} stroke={accent} strokeWidth="1.5" />
        <circle cx="199" cy="77" r="21" fill="none" stroke={line} /><text x="199" y="74" fill={ink} fontSize="9" textAnchor="middle">shared</text><text x="199" y="87" fill={muted} fontSize="8" textAnchor="middle">latent space</text>
        <path d="M234 77H275" stroke={accent} markerEnd={`url(#${arrowId})`} />
        <rect x="282" y="53" width="63" height="48" rx="6" fill={surface} stroke={line} /><text x="313" y="73" fill={ink} fontSize="9" textAnchor="middle">VLM /</text><text x="313" y="87" fill={ink} fontSize="9" textAnchor="middle">generation</text>
      </>;
      break;
    case "inference":
      art = <>
        <text x="18" y="24" fill={muted} fontSize="9" fontFamily="monospace">PREFILL</text>
        {[0,1,2,3,4].map((i) => <rect key={i} x={18+i*23} y="34" width="18" height="25" rx="3" fill={i === 4 ? accentSoft : subtle} stroke={i === 4 ? accent : line} />)}
        <path d="M136 47H167" stroke={accent} markerEnd={`url(#${arrowId})`} />
        <text x="172" y="24" fill={muted} fontSize="9" fontFamily="monospace">KV CACHE · PAGES</text>
        {[0,1,2,3,4,5].map((i) => <g key={i}><rect x={172+i*27} y="34" width="22" height="37" rx="3" fill={i < 4 ? accentSoft : surface} stroke={i < 4 ? accent : line} /><text x={183+i*27} y="57" fill={muted} fontSize="7" textAnchor="middle">{i < 4 ? `K${i+1}` : "·"}</text></g>)}
        <path d="M187 78V96H319" fill="none" stroke={line} markerEnd={`url(#${arrowId})`} />
        <text x="18" y="96" fill={ink} fontSize="9">Decode reads cached K,V</text>
        <path d="M19 109H125" stroke={line} /><path d="M19 109H69" stroke={accent} strokeWidth="2" />
        <text x="18" y="128" fill={muted} fontSize="8">memory ∝ layers × KV heads × tokens</text>
        <rect x="270" y="108" width="72" height="29" rx="4" fill={accentSoft} stroke={accent} /><text x="306" y="126" fill={ink} fontSize="9" textAnchor="middle">next token</text>
      </>;
      break;
    case "llmops":
      art = <>
        {["API", "Queue", "Model", "Trace"].map((label, i) => <g key={label}><rect x={16+i*81} y="42" width="63" height="43" rx="5" fill={i===2?accentSoft:surface} stroke={i===2?accent:line} /><text x={47+i*81} y="68" fill={ink} fontSize="9" textAnchor="middle">{label}</text>{i<3&&<path d={`M80 ${63}H92`} stroke={accent} markerEnd={`url(#${arrowId})`} />}</g>)}
        <path d="M45 106H315" stroke={line} strokeDasharray="3 3" />
        {[0,1,2,3,4,5,6].map((i) => <rect key={i} x={49+i*38} y={111+(i%2)*8} width="23" height="4" rx="2" fill={i===4?accent:line} />)}
        <text x="20" y="132" fill={muted} fontSize="8" fontFamily="monospace">metrics · logs · traces · policy</text>
        <circle cx="331" cy="117" r="12" fill={subtle} stroke={line} /><path d="M331 117V109M331 117L338 121" stroke={accent} strokeWidth="1.5" />
      </>;
      break;
    default:
      art = <>
        <rect x="24" y="32" width="60" height="45" rx="5" fill={surface} stroke={line} />
        <text x="54" y="58" fill={ink} fontSize="9" textAnchor="middle">input</text>
        <path d="M87 55H139" stroke={accent} markerEnd={`url(#${arrowId})`} />
        <circle cx="182" cy="55" r="34" fill={accentSoft} stroke={accent} />
        <text x="182" y="58" fill={ink} fontSize="9" textAnchor="middle">context</text>
        <path d="M218 55H274" stroke={accent} markerEnd={`url(#${arrowId})`} />
        <rect x="280" y="32" width="60" height="45" rx="5" fill={surface} stroke={line} />
        <text x="310" y="58" fill={ink} fontSize="9" textAnchor="middle">output</text>
      </>;
  }

  return (
    <svg
      viewBox="0 0 360 156"
      role="img"
      aria-label={`${slug} 技术结构可视化`}
      className={`block h-full w-full ${className}`}
      preserveAspectRatio="xMidYMid meet"
    >
      {common}
      {art}
    </svg>
  );
}
