// canvast's website: the menu on a phone, the manual's list of pages, and the gallery's full-size view. The pages work without it.
(() => {
  const menu = document.querySelector(".menu-btn");
  const nav = document.getElementById("site-nav");
  menu?.addEventListener("click", () => {
    const open = nav.classList.toggle("open");
    menu.setAttribute("aria-expanded", String(open));
  });

  // The manual's pages: a list beside the page on a wide window, folded above it on a narrow one.
  const fold = document.querySelector(".side-fold");
  const narrow = matchMedia("(max-width: 900px)");
  const fit = () => { if (fold) fold.open = !narrow.matches; };
  fit();
  narrow.addEventListener("change", fit);
  fold?.querySelectorAll(".side-sub a").forEach((a) => a.addEventListener("click", () => { if (narrow.matches) fold.open = false; }));

  // The gallery: a study opens full size with its credit; arrows go to the next and the last, Escape closes.
  const tiles = [...document.querySelectorAll(".gallery a.tile[data-full]")];
  if (!tiles.length) return;
  const box = document.createElement("dialog");
  box.className = "lightbox";
  box.setAttribute("aria-label", "Study, full size");
  box.innerHTML = '<div class="lightbox-inner"><img alt=""><p class="credit"><strong></strong><span></span></p>' +
    '<div class="controls"><button class="btn" type="button" data-go="-1">Previous</button><button class="btn" type="button" data-close>Close</button><button class="btn" type="button" data-go="1">Next</button></div></div>';
  document.body.append(box);
  const img = box.querySelector("img"), title = box.querySelector("strong"), credit = box.querySelector(".credit span");
  let at = 0;
  const show = (i) => {
    at = (i + tiles.length) % tiles.length;
    const t = tiles[at];
    img.src = t.dataset.full;
    img.alt = t.querySelector("img")?.alt ?? "";
    title.textContent = t.dataset.title;
    credit.textContent = t.dataset.credit;
  };
  tiles.forEach((t, i) => t.addEventListener("click", (e) => { e.preventDefault(); show(i); box.showModal(); }));
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b?.dataset.go) show(at + Number(b.dataset.go));
    else if (b?.hasAttribute("data-close") || e.target === box) box.close();
  });
  box.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") show(at + 1);
    if (e.key === "ArrowLeft") show(at - 1);
  });
})();
