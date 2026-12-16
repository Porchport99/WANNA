// Progressive enhancement. All content and images remain readable without scripts.
const language = document.querySelector('#language');
const statusNote = document.querySelector('#copied');
const copy = document.querySelector('#copy');
const views = [...document.querySelectorAll('[data-view]')];
const slides = [...document.querySelectorAll('.stage figure')];

language.hidden = false;
language.addEventListener('click', () => {
  const thai = document.documentElement.lang === 'en';
  document.documentElement.lang = thai ? 'th' : 'en';
  language.title = thai ? 'English' : 'ภาษาไทย';
  document.title = thai ? 'วันนา — นาฏศิลป์ไทยและคอมพิวเตอร์วิทัศน์' : 'WANNA — Thai classical dance and computer vision';
  statusNote.textContent = '';
});

function display(index) {
  slides.forEach((slide, i) => {
    slide.hidden = i !== index;
    views[i].setAttribute('aria-current', String(i === index));
  });
}
views.forEach((link, index) => {
  link.addEventListener('click', event => {
    event.preventDefault();
    display(index);
  });
  link.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const next = (index + (event.key === 'ArrowRight' ? 1 : -1) + slides.length) % slides.length;
    display(next);
    views[next].focus();
  });
});
const selectHash = () => {
  const index = slides.findIndex(slide => '#' + slide.id === location.hash);
  if (index >= 0) display(index);
};
display(0);
selectHash();
window.addEventListener('hashchange', selectHash);

copy.hidden = false;
copy.addEventListener('click', async () => {
  const citation = document.querySelector('#cite-text');
  const thai = document.documentElement.lang === 'th';
  try {
    await navigator.clipboard.writeText(citation.innerText);
    statusNote.textContent = thai ? 'คัดลอกแล้ว' : 'Copied';
  } catch {
    const range = document.createRange();
    range.selectNodeContents(citation);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    statusNote.textContent = thai ? 'เลือกข้อความแล้ว กดคัดลอกได้เลย' : 'Text selected. Use Copy.';
  }
});
