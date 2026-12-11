const filterButtons = document.querySelectorAll('.writing-filter');
const writingItems = document.querySelectorAll('[data-writing-item]');
const writingStatus = document.querySelector('.writing-status');

for (const button of filterButtons) {
  button.addEventListener('click', () => {
    const category = button.dataset.filter;
    let visibleCount = 0;

    for (const item of writingItems) {
      const isVisible = category === 'all' || item.dataset.category === category;
      item.hidden = !isVisible;
      if (isVisible) visibleCount += 1;
    }

    for (const filterButton of filterButtons) {
      filterButton.setAttribute('aria-pressed', String(filterButton === button));
    }

    writingStatus.textContent = `Showing ${visibleCount} ${visibleCount === 1 ? 'essay' : 'essays'}`;
  });
}
