// Copyright (c) 2026 juhan20500-create. All rights reserved.
// 개인 사용만 허용. 재배포·공유·판매 금지. 자세한 내용은 LICENSE 참고.
// Personal use only. Redistribution prohibited. See LICENSE.
// 유튜브 채널 쇼츠 탭 썸네일의 조회수 옆에 업로드 날짜를 붙인다.
// 날짜는 YouTube Data API(videos.list, snippet.publishedAt)로 가져온다.
// 유튜브가 클래스명을 자주 바꾸므로, 클래스 대신 "조회수 텍스트"를 찾아 그 옆에 붙인다.

const API_ENDPOINT = "https://youtube.googleapis.com/youtube/v3/videos";
const dateCache = {};   // videoId -> "2026.01.15"
let apiKey = null;

chrome.storage.sync.get(["ytApiKey"], (r) => {
  apiKey = (r.ytApiKey || "").trim();
  if (apiKey) scheduleScan();
});

// 쇼츠 링크 href에서 videoId 추출 (/shorts/XXXXXXXXXXX)
function idFromHref(href) {
  const m = (href || "").match(/\/shorts\/([\w-]{6,})/);
  return m ? m[1] : null;
}

function fmtDate(iso) {
  return (iso || "").slice(0, 10).replace(/-/g, ".");
}

// 조회수 텍스트를 가진 '리프' 요소를 카드 안에서 찾는다
function findViewEl(card) {
  const els = card.querySelectorAll("span,div,yt-formatted-string");
  for (const e of els) {
    if (e.children.length === 0 && /(조회수|회\b|views|view)/i.test(e.textContent)) {
      return e;
    }
  }
  return null;
}

// 카드 = 이 쇼츠 링크가 속한 그리드 아이템. 조회수 텍스트를 품은 가장 가까운 조상.
function findCard(link) {
  let el = link;
  for (let i = 0; i < 10 && el; i++) {
    if (findViewEl(el)) return el;
    el = el.parentElement;
  }
  // 조회수를 못 찾으면 표준 컨테이너로 폴백
  return link.closest(
    "ytm-shorts-lockup-view-model-v2, ytm-shorts-lockup-view-model, ytd-rich-item-renderer"
  );
}

function attachBadge(card, dateStr, id) {
  if (!card) return;
  // 응답을 기다리는 사이 이 카드가 다른 영상으로 바뀌었을 수 있다.
  // 그때 예전 날짜를 붙이면 어긋나므로, 지금 무슨 영상인지 다시 확인한다.
  if (card.dataset.ytDateId !== id) return;
  const olds = card.querySelectorAll(".yt-date-badge");
  if (olds.length === 1 && olds[0].dataset.forId === id) return;   // 이미 맞는 날짜
  olds.forEach((b) => b.remove());                                 // 어긋난 것은 모두 제거
  const badge = document.createElement("span");
  if (id) badge.dataset.forId = id;
  badge.className = "yt-date-badge";
  badge.textContent = " · " + dateStr;
  badge.style.cssText = "color:#3ea6ff;font-weight:600;white-space:nowrap;";
  const viewEl = findViewEl(card);
  if (viewEl && viewEl.parentElement) {
    viewEl.insertAdjacentElement("afterend", badge);
  } else {
    card.appendChild(badge);
  }
}

async function fetchDates(ids) {
  const out = {};
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const url = `${API_ENDPOINT}?part=snippet&id=${chunk.join(",")}&key=${apiKey}`;
    try {
      const res = await fetch(url);
      const data = await res.json();
      if (data.error) {
        console.warn("[쇼츠 날짜] API 오류:", data.error.message);
        return out;
      }
      for (const item of data.items || []) {
        out[item.id] = fmtDate(item.snippet.publishedAt);
      }
    } catch (e) {
      console.warn("[쇼츠 날짜] 요청 실패:", e);
    }
  }
  return out;
}

// 정렬을 왔다갔다 하면 스캔이 여러 개 겹친다. 늦게 끝난 예전 스캔이
// 화면을 덮어쓰지 않도록, 자기 차례가 지났으면 스스로 멈춘다.
let scanGen = 0;

async function scan() {
  if (!apiKey) return;
  const myGen = ++scanGen;
  const links = document.querySelectorAll('a[href*="/shorts/"]');
  const pending = [];   // {card, id}
  const seenCards = new Set();
  links.forEach((a) => {
    const id = idFromHref(a.getAttribute("href"));
    if (!id) return;
    const card = findCard(a);
    if (!card || seenCards.has(card)) return;
    seenCards.add(card);

    // 정렬 탭을 바꾸면 유튜브가 같은 카드에 다른 영상을 끼워 넣는다.
    // "처리했다"가 아니라 "어느 영상의 날짜인가"를 기준으로 판단해야
    // 예전 날짜가 남아 있는 일이 없다.
    if (card.dataset.ytDateId === id && card.querySelector(".yt-date-badge")) return;
    const stale = card.querySelector(".yt-date-badge");
    if (stale) stale.remove();
    card.dataset.ytDateId = id;

    if (dateCache[id]) attachBadge(card, dateCache[id], id);
    else pending.push({ card, id });
  });
  if (!pending.length) return;
  const ids = [...new Set(pending.map((p) => p.id))];
  const dates = await fetchDates(ids);
  Object.assign(dateCache, dates);
  if (myGen !== scanGen) return;        // 그 사이 정렬이 바뀌었다 — 새 스캔에 맡긴다
  pending.forEach(({ card, id }) => {
    if (dateCache[id]) attachBadge(card, dateCache[id], id);
  });
}

// 스크롤/전환으로 새 쇼츠가 로드되면 다시 훑기 (디바운스)
let t = null;
function scheduleScan() {
  clearTimeout(t);
  t = setTimeout(scan, 700);
}
// 정렬 탭(최신순·인기순·오래된순)을 바꾸면 카드 수는 그대로고 링크만 바뀌는 경우가 있다.
// childList만 보면 그 변화를 놓치므로 href 변경도 함께 감시한다.
new MutationObserver(scheduleScan).observe(document.body, {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ["href"],
});

// 정렬 칩을 누르면 목록이 통째로 바뀐다.
// 붙어 있던 날짜는 곧 다른 영상의 것이 되므로 즉시 지운다.
// (틀린 날짜가 잠깐 보이는 것보다, 없다가 다시 붙는 편이 낫다)
function clearBadges() {
  document.querySelectorAll(".yt-date-badge").forEach((b) => b.remove());
  document.querySelectorAll("[data-yt-date-id]").forEach((c) => {
    delete c.dataset.ytDateId;
  });
}

document.addEventListener("click", (e) => {
  if (e.target.closest("yt-chip-cloud-chip-renderer, tp-yt-paper-tab, #chips, [role='tab']")) {
    scanGen++;            // 진행 중이던 스캔의 결과를 버린다
    clearBadges();
    setTimeout(scan, 900);
    setTimeout(scan, 2000);
  }
}, true);

scheduleScan();
