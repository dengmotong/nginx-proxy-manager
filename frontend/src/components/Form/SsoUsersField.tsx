import { Field, useFormikContext } from "formik";
import { useEffect } from "react";
import { useAccessLists } from "src/hooks";
import { intl, T } from "src/locale";

/**
 * Per-host SSO allow list. When the selected access list defines preset users,
 * they are offered as checkboxes; at least one is required and the first user is
 * selected by default. Lists without a preset keep the free text input.
 */
export function SsoUsersField() {
	const { values, setFieldValue } = useFormikContext<any>();
	const { data } = useAccessLists(["owner"]);
	const selected = data?.find((item) => item.id === values.accessListId);
	const preset = selected?.forwardAuth?.presetUsers || [];
	const presetKey = preset.join(",");
	const current = String(values.ssoUsers || "")
		.split(",")
		.map((name) => name.trim())
		.filter(Boolean);

	// biome-ignore lint/correctness/useExhaustiveDependencies: derived from values.accessListId and values.ssoUsers
	useEffect(() => {
		if (selected?.authMode !== "forward_auth" || preset.length === 0) {
			return;
		}
		if (current.length === 0 || current.some((name) => !preset.includes(name))) {
			setFieldValue("ssoUsers", preset[0]);
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [values.accessListId, presetKey, values.ssoUsers]);

	if (selected?.authMode !== "forward_auth") {
		return null;
	}

	if (preset.length === 0) {
		return (
			<Field name="ssoUsers">
				{({ field, form }: any) => (
					<div className="mb-3">
						<label htmlFor="ssoUsers" className="form-label">
							<T id="proxy-host.sso-users" />
						</label>
						<input
							id="ssoUsers"
							type="text"
							className="form-control"
							autoComplete="off"
							placeholder="alice,bob"
							{...field}
						/>
						{form.errors.ssoUsers ? (
							<div className="text-danger small">{form.errors.ssoUsers}</div>
						) : null}
						<div className="form-hint">
							<T id="proxy-host.sso-users.no-preset" />
						</div>
					</div>
				)}
			</Field>
		);
	}

	const toggle = (user: string) => {
		const next = current.includes(user) ? current.filter((name) => name !== user) : [...current, user];
		setFieldValue("ssoUsers", next.join(","));
	};

	return (
		<div className="mb-3">
			<div className="form-label">
				<T id="proxy-host.sso-users" />
			</div>
			<div>
				{preset.map((user: string) => (
					<label className="form-check form-check-inline" key={user}>
						<input
							type="checkbox"
							className="form-check-input"
							checked={current.includes(user)}
							onChange={() => toggle(user)}
						/>
						<span className="form-check-label">{user}</span>
					</label>
				))}
			</div>
			{current.length === 0 ? (
				<div className="text-danger small">
					{intl.formatMessage({ id: "error.proxy-host.sso-users-required" })}
				</div>
			) : null}
			<div className="form-hint">
				<T id="proxy-host.sso-users.preset-help" />
			</div>
		</div>
	);
}
