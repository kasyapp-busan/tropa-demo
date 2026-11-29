// Easter eggs: five small secrets on the trail. Found ones are saved; settings shows «Пасхалки n/5».
import { save } from './save.js';

export const EGGS = [
  { id: 'logo', name: 'Пять касаний', title: 'Ты справишься ♥', sub: 'и с экзаменами, и с Эверестом. — К.' },
  { id: 'dog', name: 'Пёсик у лагеря', title: 'Погладила пёсика', sub: 'гав! это на удачу' },
  { id: 'snowman', name: 'Снеговик внизу', title: 'Снеговик в твоём шарфе', sub: 'он ждал тебя внизу всё это время' },
  { id: 'kasym', name: 'Флажок Касыма', title: 'Здесь сдался Касым', sub: 'дальше — только ты ♥' },
  { id: 'yeti', name: 'Йети', title: 'Йети!', sub: 'никто не поверит… но он помахал тебе' },
  { id: 'dizzy', name: 'Карусель', title: 'Голова кружится!', sub: 'ещё круг — и увидишь две вершины' },
  { id: 'star', name: 'Падающая звезда', title: 'Поймала звезду ✨', sub: 'загадывай желание — оно уже сбывается' },
  { id: 'dance', name: 'Танец удачи', title: 'Танец удачи', sub: 'шерпы одобряют: так задабривают гору' },
  { id: 'flag6650', name: 'Отметка 6 650', title: 'Флаг 6 650 м', sub: 'здесь экспедиция ставила свой флаг' },
  { id: 'expedition', name: 'Настоящая альпинистка', title: 'Настоящая альпинистка', sub: 'в высотной экипировке — до Лагеря I' },
];
export const EGG_REWARD = 80;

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
      push(`<small>все ${EGGS.length} из ${EGGS.length}</small><b>Все пасхалки найдены!</b><span>+${EGG_REWARD} флажков · Касым тобой гордится</span>`, 3600);
      setTimeout(() => sfx?.('summit'), 3500);
    }
    return first;
  }
  return { found, list: foundList };
}
