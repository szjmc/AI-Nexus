"use client";

import MonacoEditor, { loader } from "@monaco-editor/react";

// Monaco's default loader fetches editor assets from jsDelivr. Keep the IDE
// fully usable in offline and restricted-network deployments by serving its
// locked package assets from the same origin.
loader.config({ paths: { vs: "/monaco/vs" } });

export default MonacoEditor;
