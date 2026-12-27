// Local listings for this copy of the marketplace.
// To change a dog, edit its entry below. To add another one:
//   1. put its picture in /dogs/
//   2. add an entry to `dogs`
//   3. copy /inscription/doginal-dog-10001/ to /inscription/<its id>/
window.LOCAL_MARKET = {
  dogeUsd: 0.04928461, // DOGE price in USD on 2026-12-26 (CoinGecko); update by hand
  supply: 10000,
  dogs: [
    {
      id: "doginal-dog-10001", // also the link: /inscription/doginal-dog-10001
      number: 10001, // placeholder: outside the real 1-10,000 collection
      name: "Doginal Dog #10001",
      image: "/dogs/10001.jpg",
      priceDoge: 100000, // the dollar amount is worked out from this and dogeUsd
      owner: "Not set", // placeholder
      rarityRank: 7100, // estimate: real dog #2017 has the same traits except ears and ranks 7,077
      listedAt: "2026-12-26T00:00:00.000Z",
      // `count` is how many dogs in the 10,000 collection share the trait
      traits: [
        { category: "Background", value: "Aqua", count: 909 },
        { category: "Fur Color", value: "White", count: 2518 },
        { category: "Fur Pattern", value: "Dalmatian", count: 817 },
        { category: "Head", value: "Floppy Ears", count: 2614 },
        { category: "Eyes", value: "Visor", count: 624 },
      ],
    },
  ],
};

// Answers the marketplace's own data requests from the list above, because the
// original server is not part of this copy. Anything not listed in `handlers`
// still fails, as it did before.
(function () {
  const market = window.LOCAL_MARKET;

  const toListing = (d) => ({
    id: "local-" + d.id,
    inscriptionId: d.id,
    inscriptionNumber: d.number,
    dogName: d.name,
    imageUrl: d.image,
    priceDoge: String(d.priceDoge),
    sellerAddress: null,
    status: "active",
    createdAt: d.listedAt,
    expiresAt: null,
  });

  const sorters = {
    price: (d) => d.priceDoge,
    createdAt: (d) => Date.parse(d.listedAt),
    inscriptionNumber: (d) => d.number,
    dogNumber: (d) => d.number,
  };

  window.searchLocalDogs = (query) => {
    const q = String(query || "").trim().toLowerCase().replace(/^#/, "");
    if (!q) return [];
    return market.dogs.filter((d) => d.name.toLowerCase().includes(q) || d.id.includes(q));
  };

  const handlers = {
    "listings.getAll": (input) => {
      const key = sorters[input && input.sortBy] || sorters.createdAt;
      const dir = input && input.sortOrder === "asc" ? 1 : -1;
      const dogs = [...market.dogs].sort((a, b) => (key(a) - key(b)) * dir);
      return { listings: dogs.map(toListing), nextCursor: null };
    },
    "listings.getStats": () => ({
      floorPrice: market.dogs.length ? Math.min(...market.dogs.map((d) => d.priceDoge)) : 0,
      floorPriceChange: 0,
      volume30d: 0,
      totalVolume: 0,
      trades30d: 0,
      avgSalePrice30d: 0,
      supply: market.supply,
      listed: market.dogs.length,
      marketCap: 0,
    }),
    "inscriptions.getUnlistedDogs": () => ({ dogs: [], total: 0, nextCursor: null }),
    "wallet.getDogecoinPrice": () => market.dogeUsd,
    "search.search": (input) => {
      const found = window.searchLocalDogs(input && input.query);
      return {
        searchType: "inscription",
        total: found.length,
        results: found.map((d) => ({
          type: "inscription",
          inscriptionId: d.id,
          dogId: d.number,
          name: d.name,
          imageUrl: d.image,
          isListed: true,
          price: String(d.priceDoge),
        })),
      };
    },
  };

  const realFetch = window.fetch;
  window.fetch = function (resource, options) {
    const url = new URL(typeof resource === "string" ? resource : resource.url || resource, location.href);
    const prefix = "/api/trpc/";
    if (url.origin !== location.origin || !url.pathname.startsWith(prefix)) {
      return realFetch.apply(this, arguments);
    }
    const names = decodeURIComponent(url.pathname.slice(prefix.length)).split(",");
    if (!names.some((n) => handlers[n])) return realFetch.apply(this, arguments);

    let inputs = {};
    try {
      inputs = JSON.parse((options && options.body) || "{}");
    } catch (e) {}

    const reply = {};
    names.forEach((name, i) => {
      const input = inputs[i] && inputs[i].json;
      reply[i] = [[
        handlers[name]
          ? { result: { data: handlers[name](input) } }
          : { error: { message: name + " is not available in this copy", code: -32603, data: { code: "INTERNAL_SERVER_ERROR", httpStatus: 501, path: name } } },
      ]];
    });
    return Promise.resolve(
      new Response(JSON.stringify({ json: reply }) + "\n", {
        status: 200,
        headers: { "content-type": "application/jsonl" },
      })
    );
  };

  // "Buy" on a local dog's card opens that dog's page, where Buy Now is.
  document.addEventListener(
    "click",
    (event) => {
      const button = event.target.closest && event.target.closest("main button");
      if (!button || button.textContent.trim() !== "Buy") return;
      const card = button.closest(".rounded-lg.overflow-hidden");
      const link = card && card.querySelector('a[href^="/inscription/"]');
      const dog = link && market.dogs.find((d) => link.getAttribute("href") === "/inscription/" + d.id);
      if (!dog) return;
      event.preventDefault();
      event.stopPropagation();
      location.href = "/inscription/" + dog.id + "/";
    },
    true
  );
})();
