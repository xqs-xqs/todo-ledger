// 新记录的 id 在调 domain 之前先生成，同一次 batch 里的操作记录才能指向它；
// 重试时沿用同一个 id，服务器其实已经存过的话会报 id 重复，不会存出两条。

const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const LENGTH = 15;
/** 256 以内 36 的最大整倍数，超过的字节丢掉，免得前几个字母出现得更多 */
const UNBIASED_LIMIT = 252;

/** PocketBase 默认格式的记录 id：15 位小写字母和数字。 */
export function newRecordId(
  randomBytes: (count: number) => Uint8Array = (count) =>
    crypto.getRandomValues(new Uint8Array(count)),
): string {
  let id = "";
  while (id.length < LENGTH) {
    for (const byte of randomBytes(LENGTH)) {
      if (byte < UNBIASED_LIMIT && id.length < LENGTH) {
        id += ALPHABET[byte % ALPHABET.length];
      }
    }
  }
  return id;
}
