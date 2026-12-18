import type * as Widgets from './field-widgets'

// `#field-widgets` in server components (package.json "imports", condition "react-server"): the
// same names, rendering nothing. Composer fields are only drawn in the composer, which loads the
// real widgets (./field-widgets.ts); the public site renders sections on the server, where
// importing the widgets would put the whole composer in each page's scripts.
const none = () => null
export const MediaPickerField = none as unknown as typeof Widgets.MediaPickerField
export const FocalField = none as unknown as typeof Widgets.FocalField
export const DateField = none as unknown as typeof Widgets.DateField
export const AnchorField = none as unknown as typeof Widgets.AnchorField
export const LinkPickerField = none as unknown as typeof Widgets.LinkPickerField
export const MarkdownField = none as unknown as typeof Widgets.MarkdownField
