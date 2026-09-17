/**
 * What a support attachment may be, stated once.
 *
 * The composer names these limits above the file inputs and the server enforces them. A
 * limit written in one place and checked in another is a limit that drifts, so both sides
 * read this file. It sits in `#lib/config` rather than beside the remote functions because
 * a `.remote.ts` module may export remote functions and nothing else.
 *
 * Nothing here touches the disk or the database, so the same module is safe in the browser.
 * Magic bytes are public knowledge, not a secret.
 *
 * Deployment note, because it bites before any of this runs: adapter-node refuses a request
 * body over 512 kB by default. A deployment that accepts attachments has to set
 * `BODY_SIZE_LIMIT=16M` — three files at the cap below, plus the message and the multipart
 * overhead. `.env.example` and §12 of the spec say the same thing; this note is here because the
 * number below is the one they have to stay above.
 */

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_MESSAGE = 3;

/** Read out in the sentence above the file inputs and inside every rejection. */
export const ATTACHMENT_TYPES_SENTENCE = 'a PNG, JPEG, WebP, GIF, PDF, .txt, .log or .json file';

type SignaturePart = { offset: number; bytes: number[] };

export type AttachmentType = {
	/** Stored in `support_attachments.content_type`, served back by the download route. */
	contentType: string;
	/** Lower case, with the dot. */
	extensions: string[];
	/** How a rejection names the format. */
	label: string;
	/**
	 * Leading bytes that identify the format: one entry per accepted variant, every part of
	 * an entry has to match. `null` for the text formats, which have no signature and are
	 * checked by `isPlainText` instead.
	 */
	signatures: SignaturePart[][] | null;
};

export const attachmentTypes: AttachmentType[] = [
	{
		contentType: 'image/png',
		extensions: ['.png'],
		label: 'PNG',
		signatures: [[{ offset: 0, bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] }]]
	},
	{
		contentType: 'image/jpeg',
		extensions: ['.jpg', '.jpeg'],
		label: 'JPEG',
		signatures: [[{ offset: 0, bytes: [0xff, 0xd8, 0xff] }]]
	},
	{
		contentType: 'image/webp',
		extensions: ['.webp'],
		label: 'WebP',
		// RIFF container: the four bytes at 8 are what say it is a WebP and not a WAV.
		signatures: [
			[
				{ offset: 0, bytes: [0x52, 0x49, 0x46, 0x46] },
				{ offset: 8, bytes: [0x57, 0x45, 0x42, 0x50] }
			]
		]
	},
	{
		contentType: 'image/gif',
		extensions: ['.gif'],
		label: 'GIF',
		signatures: [
			[{ offset: 0, bytes: [0x47, 0x49, 0x46, 0x38, 0x37, 0x61] }],
			[{ offset: 0, bytes: [0x47, 0x49, 0x46, 0x38, 0x39, 0x61] }]
		]
	},
	{
		contentType: 'application/pdf',
		extensions: ['.pdf'],
		label: 'PDF',
		signatures: [[{ offset: 0, bytes: [0x25, 0x50, 0x44, 0x46, 0x2d] }]]
	},
	{
		contentType: 'text/plain',
		extensions: ['.txt', '.log'],
		label: 'plain text',
		signatures: null
	},
	{
		contentType: 'application/json',
		extensions: ['.json'],
		label: 'JSON',
		signatures: null
	}
];

/**
 * For the `accept` attribute — extensions, not media types. The browser's own guess at a
 * type is exactly what the server refuses to trust, so there is no point asking for it.
 */
export const ATTACHMENT_ACCEPT = attachmentTypes.flatMap((t) => t.extensions).join(',');

export type AttachmentVerdict = { ok: true; contentType: string } | { ok: false; message: string };

export function formatAttachmentSize(bytes: number): string {
	if (bytes < 1024) return bytes === 1 ? '1 byte' : `${bytes} bytes`;
	if (bytes < 1048576) return `${Math.round(bytes / 1024)} KB`;
	return `${(bytes / 1048576).toFixed(1)} MB`;
}

/** The type an extension claims, or `null` when nothing in the allow-list claims it. */
function typeFromName(filename: string): AttachmentType | null {
	const lower = filename.toLowerCase();
	return attachmentTypes.find((t) => t.extensions.some((ext) => lower.endsWith(ext))) ?? null;
}

/** The allow-listed extension a name ends in, spelled as it was written, or `''` for none. */
function extensionOf(filename: string): string {
	const lower = filename.toLowerCase();
	const ext = attachmentTypes
		.flatMap((t) => t.extensions)
		.find((candidate) => lower.endsWith(candidate));

	return ext ? filename.slice(filename.length - ext.length) : '';
}

/** Long enough for a descriptive name, short enough for every filesystem that will hold it. */
const MAX_FILENAME_CHARS = 120;

/**
 * A filename fit to put in a header.
 *
 * This string is written into a `Content-Disposition` header and read back by a file
 * manager; it never becomes a storage key, because keys are minted from the attachment id.
 * The path segments go because a browser on another platform sends what it likes, and the
 * quote and the backslash go because they are what delimits and escapes the header value.
 *
 * The extension is held back over the truncation and put back after it. Cutting a 130-character
 * name at 120 would take `.png` off the end, and a desktop that has lost the extension has lost
 * the only thing telling it which application opens the file — the bytes and the recorded
 * content type are still right, but nobody sees those in a file manager.
 */
export function sanitiseAttachmentName(name: string): string {
	const base = name.split(/[/\\]/).pop() ?? '';
	const cleaned = [...base]
		.filter((char) => char >= ' ' && char !== '"' && char !== '\\')
		.join('')
		.trim();

	const ext = extensionOf(cleaned);
	const stem = cleaned.slice(0, cleaned.length - ext.length).trim();

	if (!stem) return `attachment${ext}`;

	return `${stem.slice(0, MAX_FILENAME_CHARS - ext.length)}${ext}`;
}

/**
 * Everything that can be judged before a byte has been uploaded, which is why the uploader
 * can run it on `change` and the server can run it again on the file it received.
 */
export function checkAttachmentClaim(filename: string, sizeBytes: number): AttachmentVerdict {
	const type = typeFromName(filename);
	if (!type) {
		return {
			ok: false,
			message: `“${filename}” is not a type support accepts. Attach ${ATTACHMENT_TYPES_SENTENCE}.`
		};
	}

	if (sizeBytes === 0) return { ok: false, message: `“${filename}” is empty.` };

	if (sizeBytes > MAX_ATTACHMENT_BYTES) {
		return {
			ok: false,
			message:
				`“${filename}” is ${formatAttachmentSize(sizeBytes)}. ` +
				`The limit is ${formatAttachmentSize(MAX_ATTACHMENT_BYTES)} per file.`
		};
	}

	return { ok: true, contentType: type.contentType };
}

/**
 * The NUL byte is the cheap tell, the strict decode is the real one: a file full of bytes
 * that are not valid UTF-8 is not something anyone is going to read as a log.
 */
function isPlainText(bytes: Uint8Array): boolean {
	if (bytes.includes(0)) return false;

	try {
		new TextDecoder('utf-8', { fatal: true }).decode(bytes);
		return true;
	} catch {
		return false;
	}
}

/**
 * The same judgement, with the file open.
 *
 * An allow-list keyed on `.png` that never opens the file is an allow-list that accepts a
 * script called `logo.png`. That is the whole reason it exists.
 */
export function checkAttachmentBytes(filename: string, bytes: Uint8Array): AttachmentVerdict {
	const claim = checkAttachmentClaim(filename, bytes.length);
	if (!claim.ok) return claim;

	// The claim passed, so the extension matched something.
	const type = typeFromName(filename)!;

	if (type.signatures === null) {
		if (isPlainText(bytes)) return claim;
		return {
			ok: false,
			message:
				`“${filename}” is not plain text. ` +
				'A .txt, .log or .json attachment has to be readable as text.'
		};
	}

	const matches = type.signatures.some((signature) =>
		signature.every((part) =>
			part.bytes.every((byte, index) => bytes[part.offset + index] === byte)
		)
	);

	if (matches) return claim;

	return {
		ok: false,
		message:
			`“${filename}” does not contain ${type.label} data. ` +
			'The extension has to match what is in the file.'
	};
}
