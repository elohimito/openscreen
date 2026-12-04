// The fork has no publish config: it never updates itself, so it carries no app-update.yml.
// Upstream's afterPack hook refuses to pack without one, so electron-builder.custom.json5
// points here instead.
exports.default = async function afterPack() {};
