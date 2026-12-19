import React from "react";

const accent = "var(--accent)";
const ink = "var(--text-primary)";
const muted = "var(--text-muted)";
const line = "var(--border-strong)";
const surface = "var(--bg-subtle)";

type Props = { type?: string | null; className?: string };

export function KnowledgeMicroDiagram({ type, className = "" }: Props) {
  let diagram: React.ReactNode;
  switch (type) {
    case "attention_mini":
      diagram = <>
        <text x="10" y="13" fill={muted} fontSize="8" fontFamily="monospace">QKᵀ / √d → softmax</text>
        {Array.from({ length: 16 }, (_, i) => {
          const row = Math.floor(i / 4), col = i % 4;
          const strength = Math.max(0.18, 1 - Math.abs(row - col) * 0.23);
          return <rect key={i} x={15 + col * 18} y={22 + row * 10} width="15" height="7" rx="1" fill={accent} opacity={strength} />;
        })}
        <path d="M100 42H134" stroke={accent} strokeWidth="1.5" />
        {[0,1,2,3].map((i) => { const height = [9,17,12,25][i]; return <g key={i}><rect x={143 + i * 16} y={49 - height} width="10" height={height} rx="2" fill={i === 3 ? accent : line} /><text x={148 + i * 16} y="61" fill={muted} fontSize="6" textAnchor="middle">h{i+1}</text></g>; })}
      </>;
      break;
    case "rag_flow":
      diagram = <>
        {["doc", "chunk", "vec", "rank", "LLM"].map((label, i) => <g key={label}><rect x={8 + i * 42} y="24" width="34" height="24" rx="4" fill={i===4?"var(--accent-soft)":surface} stroke={i===4?accent:line} /><text x={25 + i * 42} y="39" fill={ink} fontSize="7" textAnchor="middle">{label}</text>{i < 4 && <path d={`M${43 + i * 42} 36H${48 + i * 42}`} stroke={accent} strokeWidth="1.2" />}</g>)}
        <text x="11" y="14" fill={muted} fontSize="8" fontFamily="monospace">retrieve · fuse · cite</text>
      </>;
      break;
    case "lora_matrix":
      diagram = <>
        <rect x="14" y="20" width="38" height="38" fill={surface} stroke={line} />
        {Array.from({ length: 9 }, (_, i) => <path key={i} d={`M${14 + (i+1)*3.8} 20V58M14 ${20 + (i+1)*3.8}H52`} stroke={line} strokeWidth=".45" />)}
        <text x="33" y="67" fill={muted} fontSize="7" textAnchor="middle">W₀ frozen</text>
        <path d="M60 39H79" stroke={accent} />
        <rect x="83" y="22" width="13" height="34" rx="2" fill="var(--accent-soft)" stroke={accent} />
        <text x="90" y="15" fill={muted} fontSize="7" textAnchor="middle">A</text>
        <text x="104" y="42" fill={accent} fontSize="10">×</text>
        <rect x="119" y="32" width="35" height="13" rx="2" fill={surface} stroke={line} />
        <text x="136" y="15" fill={muted} fontSize="7" textAnchor="middle">B</text>
        <path d="M158 39H180" stroke={accent} />
        <text x="187" y="42" fill={ink} fontSize="10" fontFamily="monospace">ΔW</text>
      </>;
      break;
    case "kv_cache":
      diagram = <>
        <text x="10" y="14" fill={muted} fontSize="8" fontFamily="monospace">prefill → decode</text>
        {[0,1,2,3,4,5,6].map((i) => <g key={i}><rect x={12+i*25} y="23" width="19" height="28" rx="3" fill={i<5?"var(--accent-soft)":surface} stroke={i<5?accent:line} /><text x={21.5+i*25} y="40" fill={muted} fontSize="6" textAnchor="middle">{i<5?`p${i+1}`:"+"}</text></g>)}
        <path d="M15 59H180" stroke={line} /><path d="M15 59H124" stroke={accent} strokeWidth="2" />
        <text x="185" y="42" fill={muted} fontSize="7">K,V blocks</text>
      </>;
      break;
    case "vector_sim":
      diagram = <>
        <path d="M15 56H89M23 62V15" stroke={line} />
        <path d="M23 55L75 25" stroke={accent} strokeWidth="2" />
        <path d="M23 55L72 54" stroke={ink} strokeWidth="1.5" />
        <path d="M38 55A15 15 0 0 0 36 47" fill="none" stroke={muted} />
        <text x="43" y="43" fill={accent} fontSize="7">θ</text>
        <text x="111" y="31" fill={ink} fontSize="9" fontFamily="monospace">cos θ</text>
        <text x="111" y="48" fill={muted} fontSize="8">dot / norms</text>
      </>;
      break;
    case "agent_loop":
      diagram = <>
        <circle cx="105" cy="38" r="19" fill="var(--accent-soft)" stroke={accent} />
        <text x="105" y="41" fill={ink} fontSize="8" textAnchor="middle">Agent</text>
        <rect x="14" y="19" width="48" height="19" rx="4" fill={surface} stroke={line} /><text x="38" y="31" fill={muted} fontSize="7" textAnchor="middle">observe</text>
        <rect x="151" y="19" width="52" height="19" rx="4" fill={surface} stroke={line} /><text x="177" y="31" fill={muted} fontSize="7" textAnchor="middle">tool call</text>
        <path d="M64 28H81M126 28H149M177 40V57H42V40" fill="none" stroke={accent} strokeWidth="1.2" />
        <text x="106" y="68" fill={muted} fontSize="7" textAnchor="middle">state + memory + policy</text>
      </>;
      break;
    case "gradient_step":
      diagram = <>
        <path d="M12 56H114M19 62V12" stroke={line} />
        <path d="M26 17C44 22 48 54 66 56S92 24 108 16" fill="none" stroke={ink} strokeWidth="1.5" />
        <path d="M40 31L54 48L68 54" fill="none" stroke={accent} strokeWidth="1.8" />
        <circle cx="40" cy="31" r="3" fill={accent} /><circle cx="54" cy="48" r="3" fill={accent} /><circle cx="68" cy="54" r="3" fill={accent} />
        <text x="136" y="32" fill={muted} fontSize="8">θ ← θ − η∇L</text>
        <text x="136" y="48" fill={accent} fontSize="8">learning rate η</text>
      </>;
      break;
    case "softmax_temp":
      diagram = <>
        {[0,1,2,3].map((i) => <g key={i}><rect x={19+i*37} y={54-[13,23,17,8][i]} width="21" height={[13,23,17,8][i]} rx="3" fill={i===1?accent:line} /><text x={29+i*37} y="66" fill={muted} fontSize="6" textAnchor="middle">t{i+1}</text></g>)}
        <path d="M14 54H162" stroke={line} />
        <text x="174" y="36" fill={ink} fontSize="8" fontFamily="monospace">softmax(z/T)</text>
        <text x="174" y="51" fill={muted} fontSize="7">sampling probability</text>
      </>;
      break;
    case "mcp_arch":
      diagram = <>
        {["Host", "Client", "Server"].map((label, i) => <g key={label}><rect x={10+i*70} y="25" width="55" height="31" rx="4" fill={i===1?"var(--accent-soft)":surface} stroke={i===1?accent:line} /><text x={37+i*70} y="44" fill={ink} fontSize="8" textAnchor="middle">{label}</text></g>)}
        <path d="M67 40H78M138 40H148" stroke={accent} />
        <text x="170" y="35" fill={muted} fontSize="7">tools · resources</text><text x="170" y="48" fill={accent} fontSize="7">JSON-RPC</text>
      </>;
      break;
    default:
      diagram = <>
        {[0,1,2,3].map((i) => <g key={i}><rect x={11+i*49} y="27" width="35" height="22" rx="4" fill={i===2?"var(--accent-soft)":surface} stroke={i===2?accent:line} /><text x={28+i*49} y="41" fill={ink} fontSize="7" textAnchor="middle">{["input","map","score","output"][i]}</text>{i<3&&<path d={`M47 ${38}H58`} stroke={accent} />}</g>)}
      </>;
  }

  return <svg viewBox="0 0 220 74" role="img" aria-label={`${type ?? "知识点"} 原理缩略图`} className={`h-16 w-full ${className}`} preserveAspectRatio="xMidYMid meet">{diagram}</svg>;
}
