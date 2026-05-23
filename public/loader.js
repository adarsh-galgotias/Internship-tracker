(function () {
  const loader = document.getElementById('app-loader');

  const hideLoader = () => {
    if (loader && !loader.classList.contains('hide')) {
      loader.classList.add('hide');
      setTimeout(() => loader.remove(), 500);
    }
  };

  // 1. Check if page is already loaded, or hide on load event
  if (document.readyState === 'complete') {
    setTimeout(hideLoader, 400);
  } else {
    window.addEventListener('load', () => {
      setTimeout(hideLoader, 400);
    });
  }

  // 2. Safety fallback: always hide after 3 seconds to guarantee user access
  setTimeout(hideLoader, 3000);
})();
