import { apiOutcome, type ApiState } from './api-request';

/**
 * Why a screen has nothing to show, asked once, from the screen's own main read (H-3).
 *
 * The registers read many things at once and keep only the values, which is right for drawing
 * sections and wrong for explaining an empty page: "nothing could be read" was rendered as "you are
 * not signed in" for a person who was signed in and lacked one permission. When a screen's reads
 * all came back empty, it asks its main read again and renders what that actually answered — signed
 * out, not a member, not permitted, or the service being unavailable. One extra request, and only
 * on a page that would otherwise show nothing.
 */
export const accessOf = async (path: string): Promise<ApiState> => (await apiOutcome(path)).kind;
