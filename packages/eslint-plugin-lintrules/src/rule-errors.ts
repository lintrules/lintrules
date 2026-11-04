// A rule cannot report under another rule's id, so failures are handed to `lintrules/rule-error`,
// which reports them on Program:exit. When that rule is off for the file, the failing rule reports itself.
const pending = new Map<string, string[]>();

export const ruleErrors = {
  watch(file: string) {
    pending.set(file, []);
  },
  add(file: string, message: string) {
    const list = pending.get(file);
    if (!list) return false;
    list.push(message);
    return true;
  },
  take(file: string) {
    const list = pending.get(file) ?? [];
    pending.delete(file);
    return list;
  },
};
