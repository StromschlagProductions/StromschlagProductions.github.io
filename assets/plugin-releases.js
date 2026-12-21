/* Resolve the newest stable Windows VST3 ZIP; fall back to the latest release page, never a stale ZIP. */
(function () {
  function uploadedAsset(release, repo, name) {
    const origin = "https://github.com/StromschlagProductions/" + repo + "/releases/download/" + release.tag_name + "/";
    return release.assets.find(function (asset) {
      return asset.state === "uploaded" && asset.name === name &&
        typeof asset.browser_download_url === "string" && asset.browser_download_url.startsWith(origin);
    });
  }
  function olderThan(tag, current) {
    const parse = value => /^v\d+\.\d+(?:\.\d+)?$/.test(value || '') ? value.slice(1).split('.').map(Number) : null;
    const a=parse(tag), b=parse(current);
    if (!a || !b) return false;
    for (let i=0;i<3;i++) {const x=a[i]||0,y=b[i]||0;if(x!==y)return x<y;}
    return false;
  }
  function updateLiveCard(link, card, repo, release) {
    const shown=card.querySelector("[data-version-of]");
    if(shown && olderThan(release.tag_name, shown.textContent.trim()))return;
    const product = card.getAttribute("data-live-product");
    const prefix = product + "-" + release.tag_name;
    const windows = uploadedAsset(release, repo, prefix + "-Windows-x64-VST3.zip");
    const source = uploadedAsset(release, repo, prefix + "-Source.zip");
    const checksums = uploadedAsset(release, repo, "SHA256SUMS.txt");
    const screenshot = uploadedAsset(release, repo, prefix + "-100.png");
    const build = uploadedAsset(release, repo, prefix + "-BUILDINFO.json");
    const tests = uploadedAsset(release, repo, prefix + "-Testprotokoll.md");
    // Update all fields together only for a complete official release. Keep the
    // verified static version/downloads/image if API access or any asset fails.
    if (!windows || !source || !checksums || !screenshot || !build || !tests) return;
    link.href = windows.browser_download_url;
    link.title = "Aktuelle Version " + release.tag_name + " – Windows x64 VST3 ZIP";
    card.querySelector("a[data-source-repo]").href = source.browser_download_url;
    card.querySelector("a[data-checksums-repo]").href = checksums.browser_download_url;
    card.querySelector(".visual img").src = screenshot.browser_download_url;
    card.querySelector(".visual img").alt = product + " " + release.tag_name + " – tatsächlicher Plugin-Editor";
    card.querySelector(".screenshot-link").href = screenshot.browser_download_url;
    const version = card.querySelector("[data-version-of]");
    version.textContent = release.tag_name;
    version.parentElement.hidden = false;
  }

  document.querySelectorAll("a[data-release-repo]").forEach(function (link) {
    const repo = link.getAttribute("data-release-repo");
    fetch("https://api.github.com/repos/StromschlagProductions/" + repo + "/releases/latest",
      { headers: { Accept: "application/vnd.github+json" } })
      .then(function (res) { if (!res.ok) throw Error("Release lookup failed"); return res.json(); })
      .then(function (release) {
        const card = link.closest(".plugin");
        if (card && card.hasAttribute("data-live-product")) {
          if (!release.draft && !release.prerelease && /^v\d+\.\d+(?:\.\d+)?$/.test(release.tag_name || "") && Array.isArray(release.assets)) {
            updateLiveCard(link, card, repo, release);
          }
          return;
        }
        if (!release.draft && !release.prerelease && release.tag_name) {
          document.querySelectorAll("[data-version-of=\"" + repo + "\"]").forEach(function (el) {
            el.textContent = release.tag_name;
            el.parentElement.hidden = false;
          });
        }
        if (release.draft || release.prerelease || !Array.isArray(release.assets)) return;
        // New releases carry a CI-checked screenshot manifest. Older releases keep
        // the verified immutable screenshot URL in the HTML.
        const hasScreenshots = release.assets.some(function (a) {
          return a.name === "screenshots.json" && a.state === "uploaded";
        });
        const image = link.closest(".plugin").querySelector(".visual img");
        const filename = image && new URL(image.src).pathname.split("/").pop();
        if (hasScreenshots && release.tag_name && /^oberflaeche-[a-z]+\.png$/.test(filename || "")) {
          image.src = "https://raw.githubusercontent.com/StromschlagProductions/" + repo + "/" +
            encodeURIComponent(release.tag_name) + "/docs/" + filename;
        }
        const asset = release.assets.find(function (a) {
          return a.state === "uploaded" && /\.zip$/i.test(a.name || "") &&
            /windows|win64|win-x64/i.test(a.name || "") &&
            /vst3/i.test(a.name || "") &&
            /^https:\/\/github\.com\/StromschlagProductions\//.test(a.browser_download_url || "");
        });
        if (asset) {
          link.href = asset.browser_download_url;
          link.title = "Aktuelle Version " + release.tag_name + " – Windows VST3 ZIP";
        }
      }).catch(function () { /* Keep verified static link on API errors. */ });
  });
})();
