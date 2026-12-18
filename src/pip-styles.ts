import { groupStyles } from './groups-view';
import { tokens } from './styles';

export const pipStyles = `
* { box-sizing: border-box }
html, body { height: 100%; margin: 0 }
body { ${tokens}; background: var(--bg); display: flex; flex-direction: column }
header { padding: 10px 12px 9px; background: var(--paper); border-bottom: 1px solid var(--line) }
#alerts { margin-top: 7px; padding: 7px 9px; font-size: 13px; font-weight: 600; white-space: pre-line; background: #fff1cd; color: #69430c; border-radius: 8px; max-height: 28vh; overflow: auto }
#alerts.urgent { color: #87251d; background: #ffe2dd; border-left: 4px solid #b43525 }
.top-line { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 7px }
.top-line strong { font-size: 13px }
#status { font-size: 10px; color: var(--link); background: var(--soft); padding: 3px 7px; border-radius: 12px }
.mode-switch { display: flex; gap: 3px; padding: 3px; background: var(--soft); border-radius: 9px }
.mode-switch button {
  flex: 1; min-height: 28px; border: 0; border-radius: 7px; background: transparent;
  color: var(--ink); font: 600 12px system-ui, sans-serif; cursor: pointer
}
.mode-switch button[aria-pressed="true"] { color: var(--on-accent); background: var(--accent); box-shadow: inset 0 0 0 1px var(--bbb-edge,transparent) }
.mode-switch button:focus-visible { outline: 2px solid var(--link); outline-offset: 2px }
.feed { flex: 1; min-height: 0; overflow: auto; padding: 10px 12px; overflow-anchor: none }
ol, ul { list-style: none; padding: 0; margin: 0 }
li { background: var(--paper); border: 1px solid var(--line); border-radius: 10px; padding: 8px 10px; margin-bottom: 6px; overflow-wrap: anywhere }
p { margin: 0; white-space: pre-wrap; font-size: 13px; line-height: 1.45 }
.time { display: block; text-align: right; font-size: 10px; color: var(--muted); margin-top: 4px }
small { display: block; color: var(--warn); font-size: 10px; margin-bottom: 5px }
.empty, .analysis-status { color: var(--muted); font-size: 12px }
.empty { padding: 16px 6px; text-align: center }
.analysis-status { margin-bottom: 10px }
.analysis-status.has-error { color: #825314 }
h2 { margin: 0 0 5px; font-size: 12px }
section + section { margin-top: 12px }
#ai-feed li { display: flex; justify-content: space-between; gap: 6px; align-items: start; font-size: 13px }
#ai-issues li { background: #fff3d4; color: #50370c; border-color: #efdfb7 }
.group-count { flex: none; background: var(--soft); color: var(--link); padding: 1px 5px; border-radius: 7px; font-size: 11px; font-weight: 650 }
#ai-issues .group-count { color: #50370c; background: #f5e5bb }
footer { font-size: 10px; color: var(--muted); padding: 6px 12px; border-top: 1px solid var(--line) }
#ai-feed li {flex-direction:column;align-items:stretch;gap:6px;border-radius:14px;padding:12px}
#ai-feed .group-count{font-weight:500;align-self:flex-start;background:none;padding:0;color:var(--muted)}
#ai-feed h2{font-size:14px;margin:8px 0}
@media(min-width:500px){
#ai-feed:has(#issue-section:not([hidden])):has(#question-section:not([hidden])){display:grid;grid-template-columns:minmax(0,2fr) minmax(0,3fr);gap:14px;align-content:start}
#ai-status{grid-column:1/-1}
section + section{margin-top:0}
}
[hidden] { display: none !important }
${groupStyles}
`;
