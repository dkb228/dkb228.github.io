const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');

function startHomepageMotion() {
  document.body.classList.add('intro-complete');

  if (!motionPreference.matches && 'IntersectionObserver' in window) {
    const items = document.querySelectorAll('.scene, .project-notes, .cover-view, .detail-view, .entries article, .experience dl > div');
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('arrived');
        observer.unobserve(entry.target);
      }
    }, { threshold: 0.12 });

    for (const item of items) observer.observe(item);
  }
}

const introPanel = document.querySelector('.intro-panel');
let hasEnteredSite = false;
if (introPanel) {
  try {
    hasEnteredSite = sessionStorage.getItem('portfolio-entered') === 'true';
    sessionStorage.setItem('portfolio-entered', 'true');
  } catch {
    // The intro still works when browser storage is unavailable.
  }
}

if (introPanel && !hasEnteredSite && !motionPreference.matches) {
  const introSiblings = Array.from(document.body.children).filter((element) => element !== introPanel);
  for (const element of introSiblings) element.inert = true;

  let isTearing = false;
  let isFinished = false;
  let tearTimer;

  const finishIntro = () => {
    if (isFinished) return;
    isFinished = true;
    clearTimeout(tearTimer);
    introPanel.hidden = true;
    introPanel.classList.remove('is-active', 'is-tearing', 'is-skipping');
    for (const element of introSiblings) element.inert = false;
    startHomepageMotion();
  };

  const beginTear = (skip = false) => {
    if (isFinished) return;
    if (isTearing) {
      if (skip) finishIntro();
      return;
    }

    isTearing = true;
    document.body.classList.add('intro-revealing');
    introPanel.classList.add('is-tearing');
    if (skip) introPanel.classList.add('is-skipping');
    clearTimeout(tearTimer);
    tearTimer = window.setTimeout(finishIntro, 1000);
  };

  introPanel.querySelector('.intro-paper--top').addEventListener('animationend', (event) => {
    if (event.animationName === 'intro-paper-top-exit') finishIntro();
  });
  introPanel.querySelector('.intro-skip').addEventListener('click', () => beginTear(true));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') beginTear(true);
  });
  motionPreference.addEventListener('change', (event) => {
    if (event.matches) finishIntro();
  });

  introPanel.hidden = false;
  introPanel.classList.add('is-active');
  tearTimer = window.setTimeout(() => beginTear(), 1100);
} else {
  if (introPanel) introPanel.hidden = true;
  startHomepageMotion();
}

const imageDialog = document.querySelector('.image-dialog');
if (imageDialog && typeof imageDialog.showModal === 'function') {
  const enlargedImage = imageDialog.querySelector('img');
  for (const link of document.querySelectorAll('[data-enlarge]')) {
    link.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      event.preventDefault();
      enlargedImage.src = link.href;
      enlargedImage.alt = link.querySelector('img').alt;
      imageDialog.showModal();
    });
  }

  imageDialog.addEventListener('click', (event) => {
    if (event.target === imageDialog) imageDialog.close();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && imageDialog.open) imageDialog.close();
  });
}
