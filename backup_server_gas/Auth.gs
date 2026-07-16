/**
 * Xác thực API nội bộ (main_server -> backup_server_gas) bằng shared-secret
 * token — xem docs/09-security-public-upload.md mục 9.3. Token luôn nằm
 * trong body JSON (POST) hoặc query string (GET), không dùng header vì GAS
 * Web App không đảm bảo forward header tuỳ ý một cách nhất quán.
 */

function requireValidToken_(token) {
  if (token !== getRelayToken_()) {
    throw new RelayAuthError_("invalid_token");
  }
}

function RelayAuthError_(message) {
  this.name = "RelayAuthError";
  this.message = message;
}
RelayAuthError_.prototype = Object.create(Error.prototype);

function sha256Hex_(bytes) {
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes);
  return digest
    .map(function (b) {
      const v = (b < 0 ? b + 256 : b).toString(16);
      return v.length === 1 ? "0" + v : v;
    })
    .join("");
}

function newRelayId_() {
  return Utilities.getUuid();
}

function newReceiptCode_() {
  const year = new Date().getFullYear();
  const randomHex = Math.floor(Math.random() * 0xffffff)
    .toString(16)
    .toUpperCase()
    .padStart(6, "0");
  return "TCMR-" + year + "-B" + randomHex;
}
