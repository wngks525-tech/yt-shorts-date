const keyInput = document.getElementById("key");
const msg = document.getElementById("msg");

// 저장된 키 표시(가림 상태)
chrome.storage.sync.get(["ytApiKey"], (r) => {
  if (r.ytApiKey) { keyInput.value = r.ytApiKey; msg.textContent = "저장된 키가 있습니다."; }
});

document.getElementById("save").onclick = () => {
  const key = keyInput.value.trim();
  if (!key) { msg.style.color = "#ff6b6b"; msg.textContent = "키를 입력하세요."; return; }
  chrome.storage.sync.set({ ytApiKey: key }, () => {
    msg.style.color = "#3ddc84";
    msg.textContent = "저장됨! 유튜브 쇼츠 탭을 새로고침하세요.";
  });
};
