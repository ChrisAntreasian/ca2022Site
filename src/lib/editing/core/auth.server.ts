import { ENABLE_CONTENT_EDITOR } from "$app/env/private";

export const isEditorEnabled = () => ENABLE_CONTENT_EDITOR?.trim() === "true";
