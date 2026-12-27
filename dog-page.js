// Draws a dog's own page from its entry in /local-dogs.js, using the id in the address.
(function () {
  const market = window.LOCAL_MARKET;
  const id = decodeURIComponent(location.pathname.split("/").filter(Boolean)[1] || "");
  const dog = market.dogs.find((d) => d.id === id);
  const $ = (name) => document.querySelector("[data-" + name + "]");
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
  const usd = (doge) => "($" + Math.round(doge * market.dogeUsd).toLocaleString("en-US") + ")";

  // Search
  const search = $("search");
  const results = $("results");
  const showResults = () => {
    const found = window.searchLocalDogs(search.value);
    results.hidden = !search.value.trim();
    results.innerHTML = found.length
      ? found.map((d) => `<a href="/inscription/${esc(d.id)}/" class="flex items-center space-x-3 p-3 rounded-lg hover:bg-white/5 transition-colors"><img src="${esc(d.image)}" alt="" width="48" height="48" class="rounded-lg pixelated"><span class="text-white font-medium truncate">${esc(d.name)}</span></a>`).join("")
      : '<p class="p-4 text-center text-white/60">No results found</p>';
  };
  search.addEventListener("input", showResults);
  search.addEventListener("keydown", (e) => {
    const first = window.searchLocalDogs(search.value)[0];
    if (e.key === "Enter" && first) location.href = "/inscription/" + first.id + "/";
    if (e.key === "Escape") results.hidden = true;
  });
  document.addEventListener("click", (e) => {
    if (!results.contains(e.target) && e.target !== search) results.hidden = true;
  });

  // Dialog
  const dialog = $("dialog");
  const openDialog = (title, body) => {
    $("dialog-title").textContent = title;
    $("dialog-body").innerHTML = body;
    dialog.showModal();
  };
  $("dialog-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (e) => e.target === dialog && dialog.close());
  $("wallet").addEventListener("click", () =>
    openDialog("Wallet", '<p class="text-white/70">Wallets aren\'t connected on this page.</p>')
  );

  if (!dog) {
    $("name").textContent = "Dog not found";
    $("content").hidden = true;
    return;
  }

  const price = dog.priceDoge.toLocaleString("en-US");
  document.title = dog.name + " | Doginal Dogs Marketplace";
  $("name").textContent = dog.name;
  $("id").textContent = dog.id;
  $("image").src = dog.image;
  $("image").alt = dog.name;
  $("number").textContent = "#" + dog.number;
  $("price").textContent = price;
  $("usd").textContent = usd(dog.priceDoge);
  $("owner").textContent = dog.owner;
  $("trait-count").textContent = dog.traits.length + " traits";
  $("rank").textContent = dog.rarityRank
    ? "#" + dog.rarityRank.toLocaleString("en-US") + " / " + market.supply.toLocaleString("en-US")
    : "Not ranked";
  $("traits").innerHTML = dog.traits
    .map((t) => {
      const share = t.count / market.supply;
      // The original highlights traits held by under a quarter of the collection.
      const rare = share < 0.25;
      const box = rare ? "background:rgba(96,165,250,.06);border:1px solid rgba(96,165,250,.19)" : "background:rgba(28,25,23,.5);border:1px solid rgba(255,255,255,.08)";
      const pill = rare ? "background:rgba(96,165,250,.094);color:rgb(96,165,250);border:1px solid rgba(96,165,250,.19)" : "background:rgba(255,255,255,.06);color:rgba(255,255,255,.5);border:1px solid rgba(255,255,255,.08)";
      return `<div class="flex flex-col items-start rounded-lg px-4 py-3 w-full text-left" style="${box}"><span class="text-[10px] sm:text-xs uppercase tracking-wider text-white/40 mb-0.5">${esc(t.category)}</span><span class="text-sm sm:text-base font-semibold text-white mb-1.5">${esc(t.value)}</span><span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold" style="${pill}"><span class="font-mono">${t.count.toLocaleString("en-US")}</span><span class="text-[10px] opacity-70">${Math.round(share * 100)}%</span></span></div>`;
    })
    .join("");
  $("tech-id").textContent = dog.id;
  $("tech-listed").textContent = new Date(dog.listedAt).toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" });

  $("tech-toggle").addEventListener("click", (e) => {
    const panel = $("tech");
    panel.hidden = !panel.hidden;
    e.currentTarget.setAttribute("aria-expanded", String(!panel.hidden));
  });
  $("buy").addEventListener("click", () =>
    openDialog(
      "Buy " + dog.name,
      `<div class="flex justify-between items-center mb-4"><span class="text-white/60">Price</span><span class="text-white font-semibold">${price} DOGE <span class="text-white/60 text-sm">${usd(dog.priceDoge)}</span></span></div><p class="text-white/70">Checkout isn't connected yet, so this dog can't be bought here. No payment has been taken.</p>`
    )
  );
})();
