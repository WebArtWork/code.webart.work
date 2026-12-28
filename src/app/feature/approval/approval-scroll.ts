/**
 * Brings the buttons of a new approval into view. The chat of @wawjs/ai-ngx scrolls only to the person's own message,
 * so after a long answer or a long command the agent waited for buttons below the edge that nobody saw.
 * Each approval is shown once: the person can scroll away to read before answering.
 */
export function showApprovals(root: HTMLElement): () => void {
	const seen = new WeakSet<Element>();
	const show = () => {
		for (const actions of root.querySelectorAll('ai-chat .approval-actions')) {
			if (!seen.has(actions)) {
				seen.add(actions);
				// After the chat's own scroll of the same moment.
				requestAnimationFrame(() => actions.closest('.approval')?.scrollIntoView({ block: 'end' }));
			}
		}
	};
	const observer = new MutationObserver(show);

	observer.observe(root, { childList: true, subtree: true });
	show();

	return () => observer.disconnect();
}
