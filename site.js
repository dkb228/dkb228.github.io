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
  const slideZoomToggle = imageDialog.querySelector('[data-slide-zoom]');
  if (slideZoomToggle) {
    const setSlideZoom = (zoomed) => {
      imageDialog.classList.toggle('is-zoomed', zoomed);
      slideZoomToggle.setAttribute('aria-pressed', String(zoomed));
      slideZoomToggle.textContent = zoomed ? 'Fit slide' : 'Zoom to read';
    };

    slideZoomToggle.addEventListener('click', () => setSlideZoom(!imageDialog.classList.contains('is-zoomed')));
    imageDialog.addEventListener('close', () => setSlideZoom(false));
  }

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

const photoStackStage = document.querySelector('[data-photo-stack]');
if (photoStackStage) {
  const photos = Array.from(photoStackStage.querySelectorAll('[data-photo-card]'));
  const controls = photoStackStage.parentElement.querySelector('[data-stack-controls]');
  const previousButton = controls.querySelector('[data-stack-previous]');
  const nextButton = controls.querySelector('[data-stack-next]');
  const status = controls.querySelector('[data-stack-status]');
  const mobileLayout = window.matchMedia('(max-width: 760px)');
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
  let frontIndex = 0;

  const showPhoto = (index) => {
    frontIndex = (index + photos.length) % photos.length;
    for (const [photoIndex, photo] of photos.entries()) {
      const offset = (photoIndex - frontIndex + photos.length) % photos.length;
      const slot = offset > Math.floor(photos.length / 2) ? offset - photos.length : offset;
      const isFront = photoIndex === frontIndex;
      photo.dataset.slot = String(slot);
      photo.classList.toggle('is-front', isFront);
      photo.tabIndex = mobileLayout.matches && !isFront ? -1 : 0;
    }
    status.textContent = `Photo ${frontIndex + 1} of ${photos.length}`;
  };

  const resetPerspective = () => {
    photoStackStage.style.removeProperty('--perspective-x');
    photoStackStage.style.removeProperty('--perspective-y');
  };

  const refreshLayout = () => {
    photoStackStage.classList.add('is-resizing');
    resetPerspective();
    showPhoto(frontIndex);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => photoStackStage.classList.remove('is-resizing'));
    });
  };

  previousButton.addEventListener('click', () => showPhoto(frontIndex - 1));
  nextButton.addEventListener('click', () => showPhoto(frontIndex + 1));
  mobileLayout.addEventListener('change', refreshLayout);
  window.addEventListener('resize', refreshLayout, { passive: true });
  motionPreference.addEventListener('change', (event) => {
    if (event.matches) resetPerspective();
  });
  controls.hidden = false;
  showPhoto(frontIndex);

  if (finePointer.matches) {
    photoStackStage.addEventListener('pointermove', (event) => {
      if (motionPreference.matches || event.target.closest('[data-photo-card]')) return;
      const pointerOverCard = photos.some((photo) => {
        const bounds = photo.getBoundingClientRect();
        return event.clientX >= bounds.left && event.clientX <= bounds.right
          && event.clientY >= bounds.top && event.clientY <= bounds.bottom;
      });
      if (pointerOverCard) return;
      const bounds = photoStackStage.getBoundingClientRect();
      const x = ((event.clientX - bounds.left) / bounds.width - .5) * 2;
      const y = ((event.clientY - bounds.top) / bounds.height - .5) * 2;
      photoStackStage.style.setProperty('--perspective-x', `${(x * 24).toFixed(1)}px`);
      photoStackStage.style.setProperty('--perspective-y', `${(y * 18).toFixed(1)}px`);
    }, { passive: true });
    photoStackStage.addEventListener('pointerleave', resetPerspective);
  }
}
