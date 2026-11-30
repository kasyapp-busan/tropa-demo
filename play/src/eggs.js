// Easter eggs: five small secrets on the trail. Found ones are saved; settings shows «Пасхалки n/5».
import { save } from './save.js';

export const EGGS = [
  { id: 'logo', name: 'Пять касаний', icon: '💌', souvenir: 'Открытка «Тропа»', note: '«Ты справишься ♥ — К.»', hint: 'постучи по логотипу в меню', title: 'Ты справишься ♥', sub: 'и с экзаменами, и с Эверестом. — К.' },
  { id: 'dog', name: 'Пёсик у лагеря', icon: '🛎️', souvenir: 'Медный колокольчик', note: 'звенит с ошейника лагерного пса', hint: 'поздоровайся с пёсиком у лагеря', title: 'Погладила пёсика', sub: 'гав! это на удачу' },
  { id: 'snowman', name: 'Снеговик внизу', icon: '🧣', souvenir: 'Шарфик снеговика', note: 'тёплый талисман базового лагеря', hint: 'спустись назад за базовый лагерь', title: 'Снеговик в твоём шарфе', sub: 'он ждал тебя внизу всё это время' },
  { id: 'kasym', name: 'Флажок Касыма', icon: '🩵', souvenir: 'Снежное сердечко', note: 'вылеплено Касымом на тропе', hint: 'дойди до флажка Касыма', title: 'Здесь сдался Касым', sub: 'дальше — только ты ♥' },
  { id: 'yeti', name: 'Йети', icon: '🐾', souvenir: 'След йети', note: 'отпечаток большой лапы из тумана', hint: 'присмотрись к левому краю выше', title: 'Йети!', sub: 'никто не поверит… но он помахал тебе' },
  { id: 'dizzy', name: 'Карусель', icon: '🔮', souvenir: 'Снежный шар', note: 'с миниатюрным Эверестом внутри', hint: 'покрути персонажа в гардеробе', title: 'Голова кружится!', sub: 'ещё круг — и увидишь две вершины' },
  { id: 'star', name: 'Падающая звезда', icon: '🌠', souvenir: 'Осколок звезды', note: 'желание уже сбывается', hint: 'поймай звезду в небе гардероба', title: 'Поймала звезду ✨', sub: 'загадывай желание — оно уже сбывается' },
  { id: 'dance', name: 'Танец удачи', icon: '❄️', souvenir: 'Хрустальная снежинка', note: 'поймана в вихре быстрых шагов', hint: 'потанцуй влево-вправо на тропе', title: 'Танец удачи', sub: 'шерпы одобряют: так задабривают гору' },
  { id: 'flag6650', name: 'Отметка 6 650', icon: '🎗️', souvenir: 'Лента 6 650 м', note: 'лоскут с особенной отметки', hint: 'дотянись до флага на 6 650 м', title: 'Флаг 6 650 м', sub: 'здесь экспедиция ставила свой флаг' },
  { id: 'expedition', name: 'Настоящая альпинистка', icon: '🧭', souvenir: 'Компас шерпы', note: 'указывает путь в любую метель', hint: 'дойди до Лагеря I в высотной экипировке', title: 'Настоящая альпинистка', sub: 'в высотной экипировке — до Лагеря I' },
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
    push(`<small>${first ? `сувенир ${n} из ${EGGS.length} · на полке в лавке` : 'сувенир'}</small><b>${egg.icon} ${egg.souvenir}</b><span>${egg.title} — ${egg.sub}</span>`, 3500);
    if (first && n === EGGS.length) {
      save.set({ tokens: save.get().tokens + EGG_REWARD });
      push(`<small>все ${EGGS.length} из ${EGGS.length}</small><b>Все пасхалки найдены!</b><span>+${EGG_REWARD} флажков · Касым тобой гордится</span>`, 3600);
      setTimeout(() => sfx?.('summit'), 3500);
    }
    return first;
  }
  return { found, list: foundList };
}
