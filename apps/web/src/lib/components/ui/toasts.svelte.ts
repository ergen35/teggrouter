export type ToastTone = 'neutral' | 'success' | 'danger';

export type Toast = {
	id: number;
	message: string;
	tone: ToastTone;
};

let items = $state<Toast[]>([]);
let nextId = 0;

/**
 * Transient confirmations only. Anything the user must act on, or would be harmed by
 * missing, belongs on the page — a toast that carries a decision is a message designed to
 * be lost.
 */
export const toasts = {
	get items() {
		return items;
	},

	show(message: string, tone: ToastTone = 'neutral', ttl = 5000) {
		const id = nextId++;
		items = [...items, { id, message, tone }];
		if (ttl > 0) setTimeout(() => toasts.dismiss(id), ttl);
		return id;
	},

	dismiss(id: number) {
		items = items.filter((toast) => toast.id !== id);
	},

	clear() {
		items = [];
	}
};
