// The /setup code (DESIGNOS_SETUP_CODE): at least 16 characters with some variety, such as a
// password manager's random string or the one the setup page suggests. It is the only thing
// standing between a newly deployed site and anyone who finds it first.
export const setupCodeStrong = (code: string) => code.length >= 16 && new Set(code).size >= 8
