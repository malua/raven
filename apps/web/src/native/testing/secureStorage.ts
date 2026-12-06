// Test double for capacitor-secure-storage-plugin, shared by every test that touches the keychain:
//   vi.mock("capacitor-secure-storage-plugin", () => import("<path>/testing/secureStorage"))
// `secure` is the keychain's content; clear it in afterEach.
export const secure = new Map<string, string>()

export const SecureStoragePlugin = {
    get: async ({ key }: { key: string }) => {
        if (!secure.has(key)) throw new Error("Item not found")
        return { value: secure.get(key)! }
    },
    set: async ({ key, value }: { key: string; value: string }) => { secure.set(key, value); return { value: true } },
    remove: async ({ key }: { key: string }) => ({ value: secure.delete(key) }),
    // Like the native proxy: any unknown property is a plugin method, `then` included.
    then: () => { throw new Error("SecureStoragePlugin.then() is not implemented") },
}
