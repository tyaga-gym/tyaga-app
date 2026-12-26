(function () {
  try {
    var saved = localStorage.getItem("tyaga_color_scheme");
    if (saved === "light" || saved === "dark") {
      var meta = document.querySelector('meta[name="color-scheme"]');
      if (meta) meta.setAttribute("content", saved);
      document.documentElement.style.colorScheme = saved;
      document.documentElement.dataset.colorScheme = saved;
      var color = saved === "dark" ? "#0f0f0d" : "#f6f2ea";
      var themeMetas = document.querySelectorAll('meta[name="theme-color"]');
      for (var i = 0; i < themeMetas.length; i++) {
        themeMetas[i].setAttribute("content", color);
      }
    }
  } catch (_) {
    // Private browsing or blocked storage falls back to system preference.
  }
})();
