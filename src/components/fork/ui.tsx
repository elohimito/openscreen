// The few controls the Settings window is made of.

import { type ReactNode, useId } from "react";
import styles from "./SettingsWindow.module.css";

export function Row({
	label,
	help,
	htmlFor,
	children,
}: {
	label: ReactNode;
	help?: ReactNode;
	htmlFor?: string;
	children?: ReactNode;
}) {
	return (
		<div className={styles.row}>
			<div className={styles.label}>
				{htmlFor ? <label htmlFor={htmlFor}>{label}</label> : <span>{label}</span>}
				{help ? <span className={styles.help}>{help}</span> : null}
			</div>
			{children ? <div className={styles.control}>{children}</div> : null}
		</div>
	);
}

export function Toggle({
	label,
	help,
	checked,
	disabled,
	onChange,
}: {
	label: string;
	help?: ReactNode;
	checked: boolean;
	disabled?: boolean;
	onChange: (checked: boolean) => void;
}) {
	const id = useId();
	return (
		<Row label={label} help={help} htmlFor={id}>
			<input
				id={id}
				type="checkbox"
				className={styles.checkbox}
				checked={checked}
				disabled={disabled}
				onChange={(event) => onChange(event.target.checked)}
			/>
		</Row>
	);
}

export function Select({
	label,
	help,
	value,
	options,
	onChange,
}: {
	label: string;
	help?: ReactNode;
	value: string;
	options: { value: string; label: string }[];
	onChange: (value: string) => void;
}) {
	const id = useId();
	return (
		<Row label={label} help={help} htmlFor={id}>
			<select
				id={id}
				className={styles.select}
				value={value}
				onChange={(event) => onChange(event.target.value)}
			>
				{options.map((option) => (
					<option key={option.value} value={option.value}>
						{option.label}
					</option>
				))}
			</select>
		</Row>
	);
}
