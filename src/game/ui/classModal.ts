import { CLASSES, SKILLS } from '../data/index.ts';
import { JOB_REQ, unlocked } from '../systems/classSystem.ts';
import { Panel, h } from './dom.ts';
import { L, skillCost, t } from './i18n.ts';
/** สายอาชีพ: ดูสกิล เปลี่ยนสาย และจัดสกิลลงแถบ 1–3 */
export class ClassModal extends Panel {
  wide = true; private view = '';
  title() { const c = this.ui.s.me.ch; return `${t('class')} · ${L(CLASSES[c.cls].name)} · Job ${c.jobLv}`; }
  show() { const c = this.ui.s.me.ch.cls; this.view = c === 'novice' ? 'gifted' : c; super.show(); }
  body() {
    const c = this.ui.s.me.ch, k = this.view, d = CLASSES[k], mine = k === c.cls, go = async (test: boolean) => { const r = await this.act({ c: 'job', cls: k, test }); if (r.ok) this.ui.toast(`${d.icon} ${t('job_ok')} ${L(d.name)}`, 'ok'); };
    return [
      h('div', { class: 'tabs' }, ...Object.keys(CLASSES).map(q => h('button', { class: 'btn' + (q === k ? ' on' : ''), onclick: () => { this.view = q; this.render(); } }, `${CLASSES[q].icon} ${L(CLASSES[q].name)}${q === c.cls ? ' ✓' : ''}`))),
      h('p', { style: 'margin:4px 0' }, L(d.desc)),
      ...(mine ? [] : [h('div', { class: 'acts', style: 'margin:6px 0' }, k !== 'novice' && c.cls === 'novice' && h('button', { class: 'btn pri', disabled: c.jobLv < JOB_REQ, onclick: () => go(false) }, c.jobLv < JOB_REQ ? `${t('need_job')} ${JOB_REQ} (${c.jobLv}/${JOB_REQ})` : t('job_change')), this.ui.s.testJob && h('button', { class: 'btn', onclick: () => go(true) }, '🧪 ' + t('job_test')))]),
      mine ? h('p', { class: 'mut', style: 'margin:0' }, t('bar_tip')) : '',
      ...Object.keys(SKILLS).filter(q => SKILLS[q].cls === k).sort((a, b) => SKILLS[a].job - SKILLS[b].job).map(id => { const s = SKILLS[id], has = unlocked(c, id), pas = s.kind === 'passive';
        return h('div', { class: 'row' + (mine && !has ? ' dim' : '') }, h('span', { class: 'ic' }, s.icon), h('div', { class: 'f' }, h('b', {}, L(s.name)), ' ', h('span', { class: 'chip' + (pas ? ' pas' : '') }, t(pas ? 'passive' : 'active')), h('br'), h('small', {}, `${L(s.desc)}${pas ? '' : ` · ${skillCost(s)}`}${has ? '' : ` · Job ${s.job}`}`)),
          ...(mine && has && !pas ? [0, 1, 2].map(i => h('button', { class: 'btn sm' + (c.bar[i] === id ? ' on' : ''), 'aria-label': `${L(s.name)} → ${i + 1}`, onclick: () => this.act({ c: 'bar', slot: i, skill: c.bar[i] === id ? null : id }) }, i + 1)) : [])); }),
    ].filter(q => q !== '') as Node[];
  }
}
