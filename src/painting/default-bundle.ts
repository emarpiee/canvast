// The default brushes (the original's own default presets, CC0) carried in the app, for the painting tool's resource folder.
// Imported here and only here, statically: the build then makes the bytes when this module is first loaded. Imported straight with
// import(), the build would wrap the bytes as a module of its own and copy each of its million bytes as a property (about 0.7 s of a
// stopped page each time the Painting view started).
import bytes from "./default-brushes.bundle";

export const DEFAULT_BUNDLE = bytes;
