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

/**
 * 草稿里存着的 id 已经有记录在用了，就换一个新的。
 * 这样的草稿是存上之后没清掉的旧草稿：以前看板里的添加框加完就收起，清空的草稿没来得及存进本机。
 * 拿它提交，服务器报 id 重复，应用当作“上一次其实存上了”，提示加好了却什么也没加。
 * 只比本机已经取到的记录：没有它的（比如已经从池子排进了日程）认不出来。
 */
export function unusedId(
  id: string,
  existing: readonly { id: string }[],
  fresh: () => string = newRecordId,
): string {
  return existing.some((record) => record.id === id) ? fresh() : id;
}
