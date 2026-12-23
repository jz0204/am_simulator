// Project page: the film at the top and the weather preview.
const film = document.getElementById("film"),
  sound = document.getElementById("film-sound");

// The film starts silently where that is welcome. The button replays it with music.
const quiet =
  matchMedia("(prefers-reduced-motion: reduce)").matches ||
  navigator.connection?.saveData;
let chosen = false;
sound.hidden = false;
if (!quiet) film.play().catch(() => {});
sound.addEventListener("click", () => {
  chosen = true;
  film.muted = false;
  film.currentTime = 0;
  film.play().catch(() => {});
  sound.hidden = true;
  film.focus({ preventScroll: true });
});
film.addEventListener("volumechange", () => {
  if (film.muted) return;
  chosen = true;
  sound.hidden = true;
});

// Rest the silent film while it is off screen.
let rested = false;
new IntersectionObserver(([entry]) => {
  if (chosen) return;
  if (!entry.isIntersecting && !film.paused) {
    rested = true;
    film.pause();
  } else if (entry.isIntersecting && rested) {
    rested = false;
    film.play().catch(() => {});
  }
}).observe(film);

const view = document.getElementById("sky-view"),
  choices = document.getElementById("sky-choices");
const picture = (name) => view.querySelector(`[data-sky="${name}"]`);
let current = picture("Clear"),
  request = 0;
async function show(button) {
  const next = picture(button.dataset.sky),
    turn = ++request;
  for (const b of choices.children)
    b.setAttribute("aria-pressed", String(b === button));
  next.loading = "eager";
  await next.decode().catch(() => {});
  if (turn !== request || next === current) return;
  const last = current;
  current = next;
  for (const image of view.children)
    if (image !== last && image !== next) image.hidden = true;
  view.append(next);
  next.hidden = false;
  const fade = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 450;
  await next.animate({ opacity: [0, 1] }, { duration: fade, easing: "ease-out" })
    .finished.catch(() => {});
  if (current === next) last.hidden = true;
}
choices.addEventListener("click", (e) => {
  const button = e.target.closest("button");
  if (button) show(button);
});
// Fetch a sky as soon as someone reaches for it.
for (const event of ["pointerover", "focusin"])
  choices.addEventListener(event, (e) => {
    const button = e.target.closest("button");
    if (button) picture(button.dataset.sky).loading = "eager";
  });
