import React, { useEffect, useMemo, useState } from 'react';
import Modal from 'react-modal';
import CurrencyInput from 'react-currency-input-field';
import { Chart } from 'react-chartjs-2';
import { Chart as ChartJS, BarController, LineController, CategoryScale, LinearScale, BarElement, PointElement, LineElement, Tooltip, Legend } from 'chart.js';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChevronLeft, faChevronRight, faPen, faTimes } from '@fortawesome/free-solid-svg-icons';
import type { SaldoMes } from '../../../../../backend/src/utils/fluxoResumo';
import { brl, brlCompacto } from '../../../Utils/formatos';
import { PROPS_MOEDA_BRL, parseValorMonetario } from '../../../Utils/valorMonetario';
import { CATEGORIA_CUSTEIO, CATEGORIA_INVESTIMENTO, type FluxoMesCentrosInput } from './fluxoMensalRegras';
import { margemTxt, mesInicialEvolucao, montarResumoFluxo, type LinhaResumoFluxo } from './fluxoResumoTela';

ChartJS.register(BarController, LineController, CategoryScale, LinearScale, BarElement, PointElement, LineElement, Tooltip, Legend);

/**
 * Fluxo de Caixa in the client's drawing (30/11 and 02/12/2026): saldo inicial → operacional → investimentos →
 * financiamentos → saldo final disponível, month by month, with the operacional and investimentos margins over revenue.
 * Financiamentos show pagos, novos and their own saldo (pagos − novos), without margin (client's video 11/12/2026).
 * Values open their detail; the saldo inicial of any month can be edited.
 */
const COR = {
	operacional: { bg: '#e3f3ee', cell: '#f5fbf9', text: '#0f5132' },
	investimentos: { bg: '#fcf3cf', cell: '#fffdf1', text: '#6b5208' },
	financiamentos: { bg: '#e6effc', cell: '#f6f9fe', text: '#1d3f8f' },
	saldo: { bg: '#f1f1f4', cell: '#fafafb', text: '#26262b' },
} as const;

export type GrupoValores = 'receitas' | 'custeio' | 'investimentos';

interface Props {
	dadosFluxo: FluxoMesCentrosInput[];
	meses: string[];
	ano: string;
	/** null = some accounts only (the saldo is global) or not loaded */
	saldos: SaldoMes[] | null;
	todasContas: boolean;
	erroSaldos: boolean;
	descricaoCentro: (id: string) => string;
	onDetalharCentro: (idCentro: string, mesIdx: number, tipo: 'receitas' | 'despesas', descricao: string) => void;
	onDetalharPagos: (mesIdx: number, descricao: string) => void;
	onDetalharNovos: (mesIdx: number, descricao: string) => void;
	onSalvarSaldo: (mesIdx: number, valor: number | null) => Promise<void>;
}

const th = 'px-2 py-2 text-xs font-bold whitespace-nowrap border-b border-r border-gray-200';
const td = 'px-2 py-1.5 text-right whitespace-nowrap border-b border-r border-gray-100 tabular-nums';
const corValor = (v: number | null) => (v != null && v < 0 ? '#b91c1c' : undefined);
/** Table values in whole reais (the client's drawing: "Valores em R$"); the exact value shows on hover and in the detail. */
const inteiro = (v: number) => (Math.round(v) || 0).toLocaleString('pt-BR'); // || 0: never "-0"

const FluxoResumoMensal: React.FC<Props> = ({
	dadosFluxo,
	meses,
	ano,
	saldos,
	todasContas,
	erroSaldos,
	descricaoCentro,
	onDetalharCentro,
	onDetalharPagos,
	onDetalharNovos,
	onSalvarSaldo,
}) => {
	const { linhas, total } = useMemo(() => montarResumoFluxo(dadosFluxo, ano, saldos), [dadosFluxo, ano, saldos]);
	const [mesEvolucao, setMesEvolucao] = useState<number | null>(null);
	const [centrosDe, setCentrosDe] = useState<{ idx: number; grupo: GrupoValores } | null>(null);
	const [editandoSaldo, setEditandoSaldo] = useState<number | null>(null);

	useEffect(() => setMesEvolucao(mesInicialEvolucao(linhas, total)), [linhas, total]);

	const valor = (v: number, onClick?: () => void, titulo?: string, bold = false) => (
		<td className={td} style={{ color: corValor(v), fontWeight: bold ? 700 : undefined }}>
			{v && onClick ? (
				<button type="button" className="hover:underline hover:text-blue-700 tabular-nums" onClick={onClick} title={`${brl(v)} · ${titulo ?? ''}`}>
					{inteiro(v)}
				</button>
			) : v ? (
				<span title={brl(v)}>{inteiro(v)}</span>
			) : (
				'—'
			)}
		</td>
	);
	const margem = (m: number | null) => (
		<td className={`${td} text-gray-700`} style={{ color: corValor(m) }}>
			{margemTxt(m)}
		</td>
	);

	const celulaSaldo = (l: LinhaResumoFluxo | null, campo: 'saldoInicial' | 'saldoFinal', v: number | null, editavel: boolean) => {
		const vazio = v == null;
		return (
			<td className={td} style={{ color: corValor(v), fontWeight: campo === 'saldoFinal' ? 700 : undefined }}>
				<span className="inline-flex items-center justify-end gap-1.5">
					{l && campo === 'saldoInicial' && l.saldoInformado && (
						<span className="rounded bg-blue-50 px-1 text-[10px] font-semibold text-blue-700" title="Saldo informado para este mês">
							informado
						</span>
					)}
					{vazio ? '—' : <span title={brl(v)}>{inteiro(v)}</span>}
					{editavel && l && (
						<button
							type="button"
							className="text-gray-400 hover:text-blue-700"
							onClick={() => setEditandoSaldo(l.idx)}
							title="Editar o saldo inicial deste mês"
							aria-label={`Editar o saldo inicial de ${meses[l.idx]}`}
						>
							<FontAwesomeIcon icon={faPen} size="xs" />
						</button>
					)}
				</span>
			</td>
		);
	};

	const linhaTabela = (l: LinhaResumoFluxo) => {
		const rotulo = meses[l.idx];
		// months before the início do controle (Oct/2026) are not shown
		if (l.foraDoControle) return null;
		const det = (grupo: GrupoValores) => () => setCentrosDe({ idx: l.idx, grupo });
		return (
			<tr key={rotulo} className="hover:bg-gray-50">
				<th scope="row" className={`${th} text-left sticky left-0 bg-white font-semibold z-[2]`}>
					{rotulo}
				</th>
				{celulaSaldo(l, 'saldoInicial', l.saldoInicial, todasContas && !erroSaldos)}
				{valor(l.receitas, det('receitas'), 'Ver por centro de custos')}
				{valor(l.custeio, det('custeio'), 'Ver por centro de custos')}
				{valor(l.saldoOperacional, undefined, undefined, true)}
				{margem(l.margemOperacional)}
				{valor(l.investimentos, det('investimentos'), 'Ver por centro de custos')}
				{valor(l.saldoAposInvestimentos, undefined, undefined, true)}
				{margem(l.margemInvestimentos)}
				{valor(l.pagos, () => onDetalharPagos(l.idx, `Financiamentos pagos — ${rotulo}`), 'Débitos de financiamento do mês')}
				{valor(l.novos, () => onDetalharNovos(l.idx, `Financiamentos novos — ${rotulo}`), 'Contratos novos do mês')}
				{valor(l.saldoFinanciamentos, undefined, undefined, true)}
				{celulaSaldo(l, 'saldoFinal', l.saldoFinal, false)}
			</tr>
		);
	};

	// Detail of a group in a month: one row per centro de custos, each opening its bank lines
	const centrosDoMes = useMemo(() => {
		if (!centrosDe) return [];
		const m = dadosFluxo[centrosDe.idx] ?? {};
		const fonte: Record<string, unknown> =
			centrosDe.grupo === 'receitas'
				? (m.receitas ?? {})
				: ((m.despesas?.[centrosDe.grupo === 'custeio' ? CATEGORIA_CUSTEIO : CATEGORIA_INVESTIMENTO]?.filhos ?? {}) as Record<string, unknown>);
		return Object.entries(fonte)
			.filter(([, v]) => typeof v === 'number' && v !== 0)
			.map(([id, v]) => ({ id, valor: v as number }))
			.sort((a, b) => b.valor - a.valor);
	}, [centrosDe, dadosFluxo]);

	const ev = mesEvolucao != null ? linhas[mesEvolucao] : null;
	const mesesNoControle = linhas.filter((l) => !l.foraDoControle).map((l) => l.idx);
	const navegar = (d: number) => {
		if (mesEvolucao == null) return;
		const i = mesesNoControle.indexOf(mesEvolucao) + d;
		if (i >= 0 && i < mesesNoControle.length) setMesEvolucao(mesesNoControle[i]);
	};

	const visiveis = linhas.filter((l) => !l.foraDoControle && (total.ultimoMes == null || l.idx <= total.ultimoMes));
	const grafico = {
		labels: visiveis.map((l) => meses[l.idx]),
		datasets: [
			{
				type: 'bar' as const,
				label: 'Geração de caixa',
				data: visiveis.map((l) => l.geracao),
				backgroundColor: visiveis.map((l) => (l.geracao < 0 ? 'rgba(220, 38, 38, 0.7)' : 'rgba(22, 163, 74, 0.7)')),
				order: 2,
			},
			...(todasContas && saldos
				? [
						{
							type: 'line' as const,
							label: 'Saldo final disponível',
							data: visiveis.map((l) => l.saldoFinal),
							borderColor: '#1d4ed8',
							backgroundColor: '#1d4ed8',
							tension: 0.25,
							order: 1,
						},
					]
				: []),
		],
	};

	return (
		<div className="flex flex-col gap-5 min-w-0">
			{!todasContas && (
				<p className="rounded border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
					O saldo inicial e o saldo final são globais: aparecem só com todas as contas selecionadas.
				</p>
			)}
			{todasContas && erroSaldos && (
				<p className="rounded border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">Não foi possível carregar o saldo inicial.</p>
			)}
			{todasContas && !erroSaldos && saldos && total.saldoInicial == null && (
				<p className="rounded border border-blue-200 bg-blue-50 px-4 py-2 text-sm text-blue-900">
					Informe o saldo inicial de um mês (lápis ao lado do saldo) para o sistema calcular o saldo final e levar para os meses seguintes.
				</p>
			)}

			<div className="bg-white rounded-lg border border-gray-200 overflow-auto" style={{ maxHeight: 'calc(100vh - 230px)' }} data-testid="fluxo-resumo">
				<table className="border-separate border-spacing-0 w-full text-sm">
					<thead style={{ position: 'sticky', top: 0, zIndex: 4 }}>
						<tr>
							<th rowSpan={2} className={`${th} text-left sticky left-0 z-[5] bg-gray-100`} style={{ minWidth: 92 }}>
								Mês
							</th>
							<th rowSpan={2} className={`${th} text-right`} style={{ backgroundColor: COR.saldo.bg }} title="Saldo final do mês anterior, ou o valor informado para o mês">
								Saldo inicial
							</th>
							<th colSpan={4} className={`${th} text-center`} style={{ backgroundColor: COR.operacional.bg, color: COR.operacional.text }}>
								Operacional
							</th>
							<th colSpan={3} className={`${th} text-center`} style={{ backgroundColor: COR.investimentos.bg, color: COR.investimentos.text }}>
								Investimentos
							</th>
							<th colSpan={3} className={`${th} text-center`} style={{ backgroundColor: COR.financiamentos.bg, color: COR.financiamentos.text }}>
								Financiamentos
							</th>
							<th rowSpan={2} className={`${th} text-right`} style={{ backgroundColor: COR.saldo.bg }} title="Saldo inicial + saldo após investimentos − saldo de financiamentos (pagos − novos)">
								Saldo final
								<br />
								disponível
							</th>
						</tr>
						<tr>
							{['Receitas', 'Custeio', 'Saldo', 'Margem'].map((t) => (
								<th key={`o${t}`} className={`${th} text-right`} style={{ backgroundColor: COR.operacional.bg, color: COR.operacional.text }}>
									{t}
								</th>
							))}
							{['Despesas', 'Saldo', 'Margem'].map((t) => (
								<th key={`i${t}`} className={`${th} text-right`} style={{ backgroundColor: COR.investimentos.bg, color: COR.investimentos.text }}>
									{t}
								</th>
							))}
							{[
								['Pagos', 'O que saiu das contas para pagar financiamentos; cheque especial na data em que foi liquidado'],
								['Novos', 'Contratos novos do mês pelo valor do contrato (o que entrou na conta); renegociação só pelo crédito novo liberado em conta'],
								['Saldo', 'Pagos − novos: positivo quando o mês pagou mais financiamento do que contratou'],
							].map(([t, dica]) => (
								<th key={`f${t}`} className={`${th} text-right`} style={{ backgroundColor: COR.financiamentos.bg, color: COR.financiamentos.text }} title={dica}>
									{t}
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{linhas.map(linhaTabela)}
						<tr className="font-bold" style={{ position: 'sticky', bottom: 0, zIndex: 3 }}>
							<th scope="row" className={`${th} text-left sticky left-0 z-[4] bg-gray-100 border-t-2 border-t-gray-300`}>
								Acumulado {ano}
							</th>
							{[
								total.saldoInicial,
								total.receitas,
								total.custeio,
								total.saldoOperacional,
								total.margemOperacional,
								total.investimentos,
								total.saldoAposInvestimentos,
								total.margemInvestimentos,
								total.pagos,
								total.novos,
								total.saldoFinanciamentos,
								total.saldoFinal,
							].map((v, i) => {
								const ehMargem = i === 4 || i === 7;
								return (
									<td key={i} className={`${td} bg-gray-100 border-t-2 border-t-gray-300`} style={{ color: corValor(v) }}>
										{ehMargem ? margemTxt(v) : v == null || v === 0 ? '—' : <span title={brl(v)}>{inteiro(v)}</span>}
									</td>
								);
							})}
						</tr>
					</tbody>
				</table>
			</div>
			<p className="text-xs text-gray-600 -mt-3">
				<strong>Valores em R$</strong> (sem centavos; passe o mouse para ver o valor exato).{' '}
				{linhas.some((l) => l.foraDoControle) && `O controle começa em ${meses[linhas.find((l) => !l.foraDoControle)?.idx ?? 0]}. `}
				Margens sobre a receita do mês. Pagos = débitos de financiamento nas contas; novos = contratos novos pelo valor do contrato (renegociação só pelo crédito liberado em conta);
				saldo de financiamentos = pagos − novos. Saldo final = saldo inicial + saldo após investimentos − saldo de financiamentos. O saldo inicial é só
				informativo: não entra nas margens. No acumulado vale o saldo inicial do primeiro mês.
			</p>

			{/* Saldo inicial + geração de caixa = saldo final, one month at a time */}
			{ev && (
				<section className="bg-white rounded-lg border border-gray-200 p-4" aria-label="Evolução da disponibilidade financeira">
					<div className="flex flex-wrap items-center justify-between gap-2 mb-4">
						<h3 className="text-base font-bold text-gray-800">Evolução da disponibilidade financeira</h3>
						<div className="flex items-center gap-2">
							<button type="button" className="h-8 w-8 rounded border hover:bg-gray-100 disabled:opacity-40" onClick={() => navegar(-1)} disabled={mesesNoControle.indexOf(ev.idx) <= 0} aria-label="Mês anterior">
								<FontAwesomeIcon icon={faChevronLeft} />
							</button>
							<span className="min-w-[90px] text-center font-semibold">{meses[ev.idx]}</span>
							<button
								type="button"
								className="h-8 w-8 rounded border hover:bg-gray-100 disabled:opacity-40"
								onClick={() => navegar(1)}
								disabled={mesesNoControle.indexOf(ev.idx) >= mesesNoControle.length - 1}
								aria-label="Próximo mês"
							>
								<FontAwesomeIcon icon={faChevronRight} />
							</button>
						</div>
					</div>
					<div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-3" data-testid="evolucao">
						<div className="rounded-lg border bg-gray-50 p-4 text-center">
							<p className="text-sm text-gray-600">Saldo inicial</p>
							<p className="text-2xl font-bold tabular-nums" style={{ color: corValor(ev.saldoInicial) }}>
								{ev.saldoInicial == null ? '—' : brlCompacto(ev.saldoInicial)}
							</p>
							{ev.saldoInicial != null && <p className="text-xs text-gray-500 tabular-nums">{brl(ev.saldoInicial)}</p>}
						</div>
						<span className="text-3xl text-gray-400 text-center" aria-hidden>
							+
						</span>
						<div className="rounded-lg border p-4 text-center" style={{ backgroundColor: ev.geracao < 0 ? '#fef2f2' : '#f0fdf4' }}>
							<p className="text-sm text-gray-600">{ev.geracao < 0 ? 'Consumo de caixa' : 'Geração de caixa'}</p>
							<p className="text-2xl font-bold tabular-nums" style={{ color: ev.geracao < 0 ? '#b91c1c' : '#15803d' }}>
								{brlCompacto(ev.geracao)}
							</p>
							<p className="text-xs text-gray-500 tabular-nums">
								operacional {brl(ev.saldoOperacional)} − investimentos {brl(ev.investimentos)} − financiamentos {brl(ev.saldoFinanciamentos)} (pagos {brl(ev.pagos)} − novos{' '}
								{brl(ev.novos)})
							</p>
						</div>
						<span className="text-3xl text-gray-400 text-center" aria-hidden>
							=
						</span>
						<div className="rounded-lg border bg-blue-50 p-4 text-center">
							<p className="text-sm text-gray-600">Saldo final</p>
							<p className="text-2xl font-bold tabular-nums" style={{ color: corValor(ev.saldoFinal) ?? '#1d3f8f' }}>
								{ev.saldoFinal == null ? '—' : brlCompacto(ev.saldoFinal)}
							</p>
							{ev.saldoFinal != null && <p className="text-xs text-gray-500 tabular-nums">{brl(ev.saldoFinal)}</p>}
						</div>
					</div>
					{ev.saldoFinal != null && ev.idx < 11 && <p className="mt-3 text-center text-sm text-gray-600">↳ Transportado para {meses[ev.idx + 1]} como saldo inicial.</p>}
				</section>
			)}

			{visiveis.length > 0 && (
				<section className="bg-white rounded-lg border border-gray-200 p-4 min-w-0 overflow-hidden" aria-label="Gráfico do fluxo">
					<h3 className="text-base font-bold text-gray-800 mb-3">Geração de caixa e saldo final, mês a mês</h3>
					{/* Chart.js sizes the canvas from a relative parent with a real width (it overflowed on phones) */}
					<div className="relative w-full min-w-0" style={{ height: 300 }}>
						<Chart
							type="bar"
							data={grafico as never}
							options={{
								maintainAspectRatio: false,
								plugins: { tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${brl(Number(c.raw))}` } } },
								scales: { y: { ticks: { callback: (v) => brlCompacto(Number(v)) } } },
							}}
						/>
					</div>
				</section>
			)}

			<ModalCentrosDoMes
				aberto={centrosDe != null}
				titulo={centrosDe ? `${{ receitas: 'Receitas', custeio: 'Custeio', investimentos: 'Investimentos' }[centrosDe.grupo]} — ${meses[centrosDe.idx]}` : ''}
				itens={centrosDoMes}
				descricaoCentro={descricaoCentro}
				onFechar={() => setCentrosDe(null)}
				onAbrir={(id) => {
					if (!centrosDe) return;
					onDetalharCentro(id, centrosDe.idx, centrosDe.grupo === 'receitas' ? 'receitas' : 'despesas', `${descricaoCentro(id)} — ${meses[centrosDe.idx]}`);
				}}
			/>

			{/* Always mounted, opened by isOpen: unmounting an open react-modal left the whole page aria-hidden */}
			<ModalSaldoInicial
				aberto={editandoSaldo != null}
				mes={editandoSaldo != null ? meses[editandoSaldo] : ''}
				atual={editandoSaldo != null ? linhas[editandoSaldo].saldoInicial : null}
				informado={editandoSaldo != null && linhas[editandoSaldo].saldoInformado}
				onFechar={() => setEditandoSaldo(null)}
				onSalvar={async (v) => {
					if (editandoSaldo == null) return;
					await onSalvarSaldo(editandoSaldo, v);
					setEditandoSaldo(null);
				}}
			/>
		</div>
	);
};

const ModalCentrosDoMes: React.FC<{
	aberto: boolean;
	titulo: string;
	itens: Array<{ id: string; valor: number }>;
	descricaoCentro: (id: string) => string;
	onFechar: () => void;
	onAbrir: (id: string) => void;
}> = ({ aberto, titulo, itens, descricaoCentro, onFechar, onAbrir }) => (
	<Modal
		isOpen={aberto}
		onRequestClose={onFechar}
		className="bg-white rounded-lg shadow-lg w-full max-w-lg mx-auto"
		overlayClassName="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
		contentLabel={titulo}
	>
		<div className="flex justify-between items-center px-5 py-3 border-b">
			<h2 className="text-lg font-semibold">{titulo}</h2>
			<button onClick={onFechar} aria-label="Fechar" className="text-gray-500 hover:text-gray-700">
				<FontAwesomeIcon icon={faTimes} />
			</button>
		</div>
		<ul className="px-5 py-3 divide-y text-sm">
			{itens.map((i) => (
				<li key={i.id} className="flex justify-between gap-3 py-2">
					<button type="button" className="text-left text-blue-700 hover:underline" onClick={() => onAbrir(i.id)}>
						{descricaoCentro(i.id)}
					</button>
					<span className="tabular-nums">{brl(i.valor)}</span>
				</li>
			))}
			<li className="flex justify-between gap-3 py-2 font-semibold">
				<span>Total</span>
				<span className="tabular-nums">{brl(itens.reduce((a, i) => a + Math.round(i.valor * 100), 0) / 100)}</span>
			</li>
		</ul>
	</Modal>
);

const ModalSaldoInicial: React.FC<{
	aberto: boolean;
	mes: string;
	atual: number | null;
	informado: boolean;
	onFechar: () => void;
	onSalvar: (valor: number | null) => Promise<void>;
}> = ({ aberto, mes, atual, informado, onFechar, onSalvar }) => {
	const [texto, setTexto] = useState('');
	const [salvando, setSalvando] = useState(false);
	const [erro, setErro] = useState('');
	// fresh form every time it opens (the modal stays mounted)
	useEffect(() => {
		if (!aberto) return;
		setTexto(atual == null ? '' : String(atual).replace('.', ','));
		setSalvando(false);
		setErro('');
	}, [aberto, atual]);
	const salvar = async (v: number | null) => {
		setSalvando(true);
		setErro('');
		try {
			await onSalvar(v);
		} catch (e) {
			setErro(e instanceof Error ? e.message : 'Não foi possível salvar.');
			setSalvando(false);
		}
	};
	const valorDigitado = texto.trim() === '' ? NaN : parseValorMonetario(texto);
	return (
		<Modal
			isOpen={aberto}
			onRequestClose={onFechar}
			className="bg-white rounded-lg shadow-lg w-full max-w-md mx-auto"
			overlayClassName="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
			contentLabel={`Saldo inicial de ${mes}`}
		>
			<form
				className="p-5 flex flex-col gap-3"
				onSubmit={(e) => {
					e.preventDefault();
					if (Number.isFinite(valorDigitado)) salvar(valorDigitado);
				}}
			>
				<h2 className="text-lg font-semibold">Saldo inicial de {mes}</h2>
				<p className="text-sm text-gray-600">
					Saldo de todas as contas no início do mês. Os meses seguintes partem do saldo final deste. Use valor negativo se as contas começaram o mês no
					vermelho.
				</p>
				<CurrencyInput
					{...PROPS_MOEDA_BRL}
					prefix="R$ "
					allowNegativeValue
					value={texto}
					onValueChange={(v) => setTexto(v ?? '')}
					className="w-full p-2 border rounded"
					aria-label={`Saldo inicial de ${mes}`}
					autoFocus
				/>
				{erro && (
					<p role="alert" className="text-sm text-red-700">
						{erro}
					</p>
				)}
				<div className="flex flex-wrap justify-end gap-2 mt-2">
					{informado && (
						<button type="button" disabled={salvando} onClick={() => salvar(null)} className="mr-auto px-3 py-2 text-sm text-gray-700 underline hover:text-red-700">
							Usar o saldo do mês anterior
						</button>
					)}
					<button type="button" onClick={onFechar} className="px-4 py-2 border rounded text-gray-700 hover:bg-gray-100">
						Cancelar
					</button>
					<button type="submit" disabled={salvando || !Number.isFinite(valorDigitado)} className="px-4 py-2 rounded bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50">
						{salvando ? 'Salvando…' : 'Salvar'}
					</button>
				</div>
			</form>
		</Modal>
	);
};

export default FluxoResumoMensal;
