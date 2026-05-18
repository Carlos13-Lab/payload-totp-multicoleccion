import type { I18nClient } from '@payloadcms/translations'
import type { Payload, User } from 'payload'

import { MinimalTemplate } from '@payloadcms/next/templates'

import type { CustomTranslationsKeys, CustomTranslationsObject } from '../../../i18n/types.js'
import type { NormalizedPayloadTOTPConfig, UserWithTotp } from '../../../types.js'

import { getTotpOptionsForCollection } from '../../../utilities/getTotpOptionsForCollection.js'
import Form from './Form.js'
import styles from './index.module.css'

type Args = {
	i18n: I18nClient<CustomTranslationsObject, CustomTranslationsKeys>
	payload: Payload
	pluginOptions: NormalizedPayloadTOTPConfig
	user: User
}

export const Remove: React.FC<Args> = (args) => {
	const {
		i18n,
		payload: {
			config: {
				routes: { api: apiRoute },
				serverURL,
			},
		},
		pluginOptions,
		user: _user,
	} = args
	const user = _user as UserWithTotp
	const totpOptions = getTotpOptionsForCollection({
		collection: user.collection,
		pluginOptions,
	})

	return (
		<MinimalTemplate className={styles.root}>
			<h1>{i18n.t('totpPlugin:verify:title')}</h1>
			<p>
				{i18n
					.t('totpPlugin:setup:enterCode')
					.replace('{digits}', totpOptions.digits.toString())}
			</p>
			<Form
				apiRoute={apiRoute}
				collection={user.collection}
				length={totpOptions.digits}
				serverURL={serverURL}
			/>
		</MinimalTemplate>
	)
}
