import cn from "classnames";
import EasyModal, { type InnerModalProps } from "ez-modal-react";
import { Field, Form } from "formik";
import { type ReactNode, useState } from "react";
import { Alert } from "react-bootstrap";
import Modal from "react-bootstrap/Modal";
import type { AccessListClient, AccessListItem } from "src/api/backend";
import { AccessClientFields, BasicAuthFields, Button, Loading } from "src/components";
import { FormModal } from "src/components/Form";
import { useAccessList, useSetAccessList } from "src/hooks";
import { intl, T } from "src/locale";
import { validateString } from "src/modules/Validations";
import { showObjectSuccess } from "src/notifications";

const showAccessListModal = (id: number | "new") => {
	EasyModal.show(AccessListModal, { id });
};

interface Props extends InnerModalProps {
	id: number | "new";
}
const AccessListModal = EasyModal.create(({ id, visible, remove }: Props) => {
	const { data, isLoading, error } = useAccessList(id, ["items", "clients"]);
	const { mutate: setAccessList } = useSetAccessList();
	const [errorMsg, setErrorMsg] = useState<ReactNode | null>(null);
	const [isSubmitting, setIsSubmitting] = useState(false);

	const validate = (values: any): string | null => {
		const items = (values.items || []).filter((i: AccessListItem) => i.username?.trim() !== "");
		const clients = (values.clients || []).filter((i: AccessListClient) => i.address?.trim() !== "");

		if (values.authMode === "forward_auth") {
			const forwardAuth = values.forwardAuth || {};

			if (!forwardAuth.verifyUrl?.trim()) {
				return intl.formatMessage({ id: "error.access.forward-auth-verify-url" });
			}

			if (forwardAuth.redirectType === "url") {
				if (!forwardAuth.redirectUrl?.trim()) {
					return intl.formatMessage({ id: "error.access.forward-auth-redirect-url" });
				}
			} else if (!forwardAuth.redirectHeader?.trim()) {
				return intl.formatMessage({ id: "error.access.forward-auth-redirect-header" });
			}

			return null;
		}

		// either Auths or Clients must be defined
		if (items.length === 0 && clients.length === 0) {
			return intl.formatMessage({ id: "error.access.at-least-one" });
		}

		// ensure the items don't contain the same username twice
		const usernames = items.map((i: AccessListItem) => i.username);
		const uniqueUsernames = Array.from(new Set(usernames));
		if (usernames.length !== uniqueUsernames.length) {
			return intl.formatMessage({ id: "error.access.duplicate-usernames" });
		}

		return null;
	};

	const onSubmit = async (values: any, { setSubmitting }: any) => {
		if (isSubmitting) return;

		const vErr = validate(values);
		if (vErr) {
			setErrorMsg(vErr);
			return;
		}

		setIsSubmitting(true);
		setErrorMsg(null);

		const { ...payload } = {
			id: id === "new" ? undefined : id,
			...values,
		};

		// Filter out "items" to only use the "username" and "password" fields
		payload.items = (values.items || [])
			.filter((i: AccessListItem) => i.username?.trim() !== "")
			.map((i: AccessListItem) => ({
				username: i.username,
				password: i.password,
			}));

		// Filter out "clients" to only use the "directive" and "address" fields
		payload.clients = (values.clients || []).map((i: AccessListClient) => ({
			directive: i.directive,
			address: i.address,
		}));

		// Only the fields the API knows about; the rest is form state
		payload.authMode = values.authMode === "forward_auth" ? "forward_auth" : "basic";
		payload.forwardAuth =
			payload.authMode === "forward_auth"
				? {
						verifyUrl: values.forwardAuth?.verifyUrl?.trim(),
						redirectHeader:
							values.forwardAuth?.redirectType === "url"
								? undefined
								: values.forwardAuth?.redirectHeader?.trim() || undefined,
						redirectUrl:
							values.forwardAuth?.redirectType === "url"
								? values.forwardAuth?.redirectUrl?.trim() || undefined
								: undefined,
						userHeader: values.forwardAuth?.userHeader?.trim() || undefined,
						presetUsers: (values.forwardAuth?.presetUsersText || "")
							.split(",")
							.map((user: string) => user.trim())
							.filter(Boolean),
					}
				: null;

		setAccessList(payload, {
			onError: (err: any) => setErrorMsg(<T id={err.message} />),
			onSuccess: () => {
				showObjectSuccess("access-list", "saved");
				remove();
			},
			onSettled: () => {
				setIsSubmitting(false);
				setSubmitting(false);
			},
		});
	};

	const toggleClasses = "form-check-input";
	const toggleEnabled = cn(toggleClasses, "bg-cyan");

	return (
		<>
			{(isLoading || (error && !data)) && (
				<Modal show={visible} onHide={remove}>
					{!isLoading && error && (
						<Alert variant="danger" className="m-3">
							{error?.message || "Unknown error"}
						</Alert>
					)}
					{isLoading && <Loading noLogo />}
				</Modal>
			)}
			{!isLoading && data && (
				<FormModal
					show={visible}
					onHide={remove}
					preventHide={isSubmitting}
					initialValues={
						{
							name: data?.name,
							satisfyAny: data?.satisfyAny,
							passAuth: data?.passAuth,
							authMode: data?.authMode || "basic",
							forwardAuth: {
								// Form-only: which preset filled the fields, and which redirect mode is shown
								preset:
									data?.forwardAuth?.verifyUrl?.includes("tinyauth") ||
									data?.forwardAuth?.verifyUrl?.includes(":3001/auth")
										? "tinyauth"
										: "custom",
								redirectType: data?.forwardAuth?.redirectUrl && !data?.forwardAuth?.redirectHeader
									? "url"
									: "header",
								verifyUrl: data?.forwardAuth?.verifyUrl || "",
								redirectHeader: data?.forwardAuth?.redirectHeader || "",
								redirectUrl: data?.forwardAuth?.redirectUrl || "",
								userHeader: data?.forwardAuth?.userHeader || "",
								presetUsersText: (data?.forwardAuth?.presetUsers || []).join(","),
							},
							items: data?.items || [],
							clients: data?.clients || [],
						}
					}
					onSubmit={onSubmit}
				>
					{({ onHide, setFieldValue }: any) => (
						<Form>
							<Modal.Header closeButton>
								<Modal.Title>
									<T id={data?.id ? "object.edit" : "object.add"} tData={{ object: "access-list" }} />
								</Modal.Title>
							</Modal.Header>
							<Modal.Body className="p-0">
								<Alert variant="danger" show={!!errorMsg} onClose={() => setErrorMsg(null)} dismissible>
									{errorMsg}
								</Alert>
								<div className="card m-0 border-0">
									<div className="card-header">
										<ul className="nav nav-tabs card-header-tabs" data-bs-toggle="tabs">
											<li className="nav-item" role="presentation">
												<a
													href="#tab-details"
													className="nav-link active"
													data-bs-toggle="tab"
													aria-selected="true"
													role="tab"
												>
													<T id="column.details" />
												</a>
											</li>
											<li className="nav-item" role="presentation">
												<a
													href="#tab-auth"
													className="nav-link"
													data-bs-toggle="tab"
													aria-selected="false"
													tabIndex={-1}
													role="tab"
												>
													<T id="column.authorizations" />
												</a>
											</li>
											<li className="nav-item" role="presentation">
												<a
													href="#tab-rules"
													className="nav-link"
													data-bs-toggle="tab"
													aria-selected="false"
													tabIndex={-1}
													role="tab"
												>
													<T id="column.rules" />
												</a>
											</li>
										</ul>
									</div>
									<div className="card-body">
										<div className="tab-content">
											<div className="tab-pane active show" id="tab-details" role="tabpanel">
												<Field name="name" validate={validateString(1, 255)}>
													{({ field, form }: any) => (
														<div>
															<label htmlFor="name" className="form-label">
																<T id="column.name" />
															</label>
															<input
																id="name"
																type="text"
																required
																autoComplete="off"
																className="form-control"
																{...field}
															/>
															{form.errors.name ? (
																<div className="invalid-feedback">
																	{form.errors.name && form.touched.name
																		? form.errors.name
																		: null}
																</div>
															) : null}
														</div>
													)}
												</Field>
												<div className="my-3">
													<h3 className="py-2">
														<T id="options" />
													</h3>
													<div className="divide-y">
														<div>
															<label className="row" htmlFor="satisfyAny">
																<span className="col">
																	<T id="access-list.satisfy-any" />
																</span>
																<span className="col-auto">
																	<Field name="satisfyAny" type="checkbox">
																		{({ field }: any) => (
																			<label className="form-check form-check-single form-switch">
																				<input
																					id="satisfyAny"
																					className={
																						field.value
																							? toggleEnabled
																							: toggleClasses
																					}
																					type="checkbox"
																					name={field.name}
																					checked={field.value}
																					onChange={(e: any) => {
																						setFieldValue(
																							field.name,
																							e.target.checked,
																						);
																					}}
																				/>
																			</label>
																		)}
																	</Field>
																</span>
															</label>
														</div>
														<div>
															<label className="row" htmlFor="passAuth">
																<span className="col">
																	<T id="access-list.pass-auth" />
																</span>
																<span className="col-auto">
																	<Field name="passAuth" type="checkbox">
																		{({ field }: any) => (
																			<label className="form-check form-check-single form-switch">
																				<input
																					id="passAuth"
																					className={
																						field.value
																							? toggleEnabled
																							: toggleClasses
																					}
																					type="checkbox"
																					name={field.name}
																					checked={field.value}
																					onChange={(e: any) => {
																						setFieldValue(
																							field.name,
																							e.target.checked,
																						);
																					}}
																				/>
																			</label>
																		)}
																	</Field>
																</span>
															</label>
														</div>
													</div>
												</div>
											</div>
											<div className="tab-pane" id="tab-auth" role="tabpanel">
												<Field name="authMode">
													{({ field, form }: any) => {
														const forwardAuth = form.values.forwardAuth || {};
														return (
															<>
																<div className="mb-3">
																	<label htmlFor="authMode" className="form-label">
																		<T id="access-list.auth-mode" />
																	</label>
																	<select
																		id="authMode"
																		className="form-select"
																		{...field}
																	>
																		<option value="basic">
																			{intl.formatMessage({
																				id: "access-list.auth-mode.basic",
																			})}
																		</option>
																		<option value="forward_auth">
																			{intl.formatMessage({
																				id: "access-list.auth-mode.forward-auth",
																			})}
																		</option>
																	</select>
																	<div className="form-hint">
																		{intl.formatMessage({
																			id: "access-list.auth-mode.help",
																		})}
																	</div>
																</div>

																{field.value === "forward_auth" ? (
																	<>
																		<div className="mb-3">
																			<label
																				htmlFor="forwardAuthPreset"
																				className="form-label"
																			>
																				<T id="access-list.forward-auth.preset" />
																			</label>
																			<Field name="forwardAuth.preset">
																				{({ field: presetField }: any) => (
																					<select
																						id="forwardAuthPreset"
																						className="form-select"
																						{...presetField}
																						onChange={(e: any) => {
																							presetField.onChange(e);
																							if (
																								e.target.value ===
																								"tinyauth"
																							) {
																								form.setFieldValue(
																									"forwardAuth.verifyUrl",
																									"http://127.0.0.1:3001/auth",
																								);
																								form.setFieldValue(
																									"forwardAuth.redirectType",
																									"header",
																								);
																								form.setFieldValue(
																									"forwardAuth.redirectHeader",
																									"x-tinyauth-location",
																								);
																							}
																						}}
																					>
																						<option value="custom">
																							{intl.formatMessage({
																								id: "access-list.forward-auth.preset.custom",
																							})}
																						</option>
																						<option value="tinyauth">
																							Tinyauth
																						</option>
																					</select>
																				)}
																			</Field>
																		</div>

																		<Field name="forwardAuth.verifyUrl">
																			{({ field: urlField }: any) => (
																				<div className="mb-3">
																					<label
																						htmlFor="forwardAuthVerifyUrl"
																						className="form-label"
																					>
																						<T id="access-list.forward-auth.verify-url" />
																					</label>
																					<input
																						id="forwardAuthVerifyUrl"
																						type="text"
																						required
																						autoComplete="off"
																						className="form-control"
																						placeholder="http://127.0.0.1:3001/auth"
																						{...urlField}
																					/>
																					<div className="form-hint">
																						<T id="access-list.forward-auth.verify-url.help" />
																					</div>
																				</div>
																			)}
																		</Field>

																		<Field name="forwardAuth.presetUsersText">
																			{({ field: usersField }: any) => (
																				<div className="mb-3">
																					<label
																						htmlFor="forwardAuthPresetUsers"
																						className="form-label"
																					>
																						<T id="access-list.forward-auth.preset-users" />
																					</label>
																					<input
																						id="forwardAuthPresetUsers"
																						type="text"
																						autoComplete="off"
																						className="form-control"
																						placeholder="admin,alice,bob"
																						{...usersField}
																					/>
																					<div className="form-hint">
																						<T id="access-list.forward-auth.preset-users.help" />
																					</div>
																				</div>
																			)}
																		</Field>

																		<Field name="forwardAuth.redirectType">
																			{({ field: typeField }: any) => (
																				<div className="mb-3">
																					<label
																						htmlFor="forwardAuthRedirectType"
																						className="form-label"
																					>
																						<T id="access-list.forward-auth.redirect-type" />
																					</label>
																					<select
																						id="forwardAuthRedirectType"
																						className="form-select"
																						{...typeField}
																					>
																						<option value="header">
																							{intl.formatMessage({
																								id: "access-list.forward-auth.redirect-type.header",
																							})}
																						</option>
																						<option value="url">
																							{intl.formatMessage({
																								id: "access-list.forward-auth.redirect-type.url",
																							})}
																						</option>
																					</select>
																				</div>
																			)}
																		</Field>

																		{forwardAuth.redirectType === "url" ? (
																			<Field name="forwardAuth.redirectUrl">
																				{({ field: redirectField }: any) => (
																					<div className="mb-3">
																						<label
																							htmlFor="forwardAuthRedirectUrl"
																							className="form-label"
																						>
																							<T id="access-list.forward-auth.redirect-url" />
																						</label>
																						<input
																							id="forwardAuthRedirectUrl"
																							type="text"
																							autoComplete="off"
																							className="form-control"
																							placeholder="https://auth.example.com/?rd=$scheme://$http_host$request_uri"
																							{...redirectField}
																						/>
																						<div className="form-hint">
																							<T id="access-list.forward-auth.redirect-url.help" />
																						</div>
																					</div>
																				)}
																			</Field>
																		) : (
																			<Field name="forwardAuth.redirectHeader">
																				{({ field: headerField }: any) => (
																					<div className="mb-3">
																						<label
																							htmlFor="forwardAuthRedirectHeader"
																							className="form-label"
																						>
																							<T id="access-list.forward-auth.redirect-header" />
																						</label>
																						<input
																							id="forwardAuthRedirectHeader"
																							type="text"
																							autoComplete="off"
																							className="form-control"
																							placeholder="x-tinyauth-location"
																							{...headerField}
																						/>
																						<div className="form-hint">
																							<T id="access-list.forward-auth.redirect-header.help" />
																						</div>
																					</div>
																				)}
																			</Field>
																		)}

																		<Field name="forwardAuth.userHeader">
																			{({ field: userField }: any) => (
																				<div className="mb-3">
																					<label
																						htmlFor="forwardAuthUserHeader"
																						className="form-label"
																					>
																						<T id="access-list.forward-auth.user-header" />
																					</label>
																					<input
																						id="forwardAuthUserHeader"
																						type="text"
																						autoComplete="off"
																						className="form-control"
																						placeholder="remote-user"
																						{...userField}
																					/>
																					<div className="form-hint">
																						<T id="access-list.forward-auth.user-header.help" />
																					</div>
																				</div>
																			)}
																		</Field>
																	</>
																) : (
																	<BasicAuthFields
																		initialValues={data?.items || []}
																	/>
																)}
															</>
														);
													}}
												</Field>
											</div>
											<div className="tab-pane" id="tab-rules" role="tabpanel">
												<AccessClientFields initialValues={data?.clients || []} />
											</div>
										</div>
									</div>
								</div>
							</Modal.Body>
							<Modal.Footer>
								<Button data-bs-dismiss="modal" onClick={onHide} disabled={isSubmitting}>
									<T id="cancel" />
								</Button>
								<Button
									type="submit"
									actionType="primary"
									className="ms-auto bg-cyan"
									data-bs-dismiss="modal"
									isLoading={isSubmitting}
									disabled={isSubmitting}
								>
									<T id="save" />
								</Button>
							</Modal.Footer>
						</Form>
					)}
				</FormModal>
			)}
		</>
	);
});

export { showAccessListModal };
