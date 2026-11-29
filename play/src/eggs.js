// Easter eggs: five small secrets on the trail. Found ones are saved; settings shows «Пасхалки n/5».
import { save } from './save.js';

export const EGGS = [
  { id: 'logo', name: 'Пять касаний', title: 'Ты справишься ♥', sub: 'и с экзаменами, и с Эверестом. — К.' },
  { id: 'dog', name: 'Пёсик у лагеря', title: 'Погладила пёсика', sub: 'гав! это на удачу' },
  { id: 'snowman', name: 'Снеговик внизу', title: 'Снеговик в твоём шарфе', sub: 'он ждал тебя внизу всё это время' },
  { id: 'kass', name: 'Флажок Касса', title: 'Здесь сдался Касс', sub: 'дальше — только ты ♥' },
  { id: 'yeti', name: 'Йети', title: 'Йети!', sub: 'никто не поверит… но он помахал тебе' },
];
export const EGG_REWARD = 50;

export function createEggs({ sfx }) {
  const el = document.createElement('div');
  el.id = 'egg-toast';
  document.body.appendChild(el);
  let hideT = 0, queue = [];
  function show(html, ms) {
    el.innerHTML = html; el.classList.add('on');
    clearTimeout(hideT); hideT = setTimeout(() => { el.classList.remove('on'); setTimeout(next, 350); }, ms);
  }
  function next() { const q = queue.shift(); if (q) show(q.html, q.ms); }
  function push(html, ms) { queue.push({ html, ms }); if (!el.classList.contains('on') && queue.length === 1) next(); }

  const foundList = () => save.get().eggs || [];
  function found(id) {
    const egg = EGGS.find((e) => e.id === id);
    const list = foundList();
    const first = !list.includes(id);
    if (first) save.set({ eggs: [...list, id] });
    const n = foundList().length;
    sfx?.('egg');
    push(`<small>${first ? `пасхалка ${n} из ${EGGS.length}` : 'пасхалка'}</small><b>${egg.title}</b><span>${egg.sub}</span>`, 3200);
    if (first && n === EGGS.length) {
      save.set({ tokens: save.get().tokens + EGG_REWARD });
      push(`<small>все ${EGGS.length} из ${EGGS.length}</small><b>Все пасхалки найдены!</b><span>+${EGG_REWARD} флажков · Касс тобой гордится</span>`, 3600);
      setTimeout(() => sfx?.('summit'), 3500);
    }
    return first;
  }
  return { found, list: foundList };
}
