export function appendSearchParams(path: string, params: Record<string, string | undefined>): string {
	const searchParams = new URLSearchParams()

	for (const [key, value] of Object.entries(params)) {
		if (value) {
			searchParams.set(key, value)
		}
	}

	const paramsString = searchParams.toString()

	if (!paramsString) {
		return path
	}

	return `${path}${path.includes('?') ? '&' : '?'}${paramsString}`
}
