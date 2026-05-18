import type { ServerComponentProps } from 'payload'

import { formatAdminURL } from '@payloadcms/ui/shared'
import { headers } from 'next/headers.js'
import { redirect } from 'next/navigation.js'

import type { NormalizedPayloadTOTPConfig, UserWithTotp } from '../../types.js'

import { appendSearchParams } from '../../utilities/appendSearchParams.js'
import { normalizePathname } from '../../utilities/normalizePathname.js'
import TOTPProviderClient from './index.client.js'

type Args = {
	children: React.ReactNode
	pluginOptions: NormalizedPayloadTOTPConfig
} & ServerComponentProps

export const TOTPProvider = async (args: Args) => {
	const { children, payload, pluginOptions, user: _user } = args
	const user = _user as UserWithTotp
	const headersList = await headers()
	const pathname = headersList.get('x-pathname') || '/'
	const collection = user?.collection

	const verifyPath = formatAdminURL({
		adminRoute: payload.config.routes.admin,
		path: '/verify-totp',
	})
	const verifyUrl = appendSearchParams(verifyPath, { collection })

	const setupPath = formatAdminURL({
		adminRoute: payload.config.routes.admin,
		path: '/setup-totp',
	})
	const setupUrl = appendSearchParams(setupPath, { collection })
	const normalizedPathname = normalizePathname(pathname)
	const normalizedVerifyUrl = normalizePathname(verifyPath)
	const normalizedSetupUrl = normalizePathname(setupPath)

	if (
		user &&
		user.hasTotp &&
		!['api-key', 'totp'].includes(user._strategy || '') &&
		normalizedPathname !== normalizedVerifyUrl
	) {
		redirect(
			`${payload.config.serverURL}${appendSearchParams(verifyUrl, {
				back: pathname,
			})}`,
		)
	} else if (
		user &&
		!user.hasTotp &&
		pluginOptions.forceSetup &&
		normalizedPathname !== normalizedSetupUrl &&
		user._strategy !== 'api-key'
	) {
		redirect(
			`${payload.config.serverURL}${appendSearchParams(setupUrl, {
				back: pathname,
			})}`,
		)
	} else {
		return (
			<TOTPProviderClient
				forceSetup={pluginOptions.forceSetup}
				setupUrl={setupUrl}
				verifyUrl={verifyUrl}
			>
				{children}
			</TOTPProviderClient>
		)
	}
}
