import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { toast } from 'react-toastify';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faFileExcel, faPen, faSearch } from '@fortawesome/free-solid-svg-icons';
import BreadCrumb from '../../components/BreadCrumb';
import { getRelatorioSemEfeito, type LinhaSemEfeito } from '../../services/relatorioService';
import { listarContas } from '../../services/contaCorrenteService';
import { listarPlanoContas } from '../../services/planoContasService';
import { buscarMovimentoBancarioById, salvarMovimentoBancario, type MovimentoBancarioEdicao } from '../../services/movimentoBancarioService';
import { agruparSemEfeito, totaisSemEfeito } from '../../../../backend/src/utils/semEfeito';
import type { MovimentoBancario } from '../../../../backend/src/models/MovimentoBancario';
import type { PlanoConta } from '../../../../backend/src/models/PlanoConta';
import { getBancoLogo } from '../../Utils/bancoUtils';
import { brl } from '../../Utils/formatos';
import { FORMATO_BRL, planilhaComFormatos } from '../Dashboard/planilhaDashboard';
import ConciliarPlano from '../Financeiro/ConciliacaoBancaria/Modals/ConciliarPlano';
import { montarMovimentoConciliacaoIndividual, type DadosConciliacao } from '../Financeiro/ConciliacaoBancaria/conciliacaoPayload';
import { intervaloDoMes, mesAtualISO, rotuloMes } from './semEfeitoPeriodo';

/**
 * Relatórios › Movimentações sem efeito (asked by the client on 02/12/2026): the month's lines classified as
 * "sem efeito", split into internas / aplicações e resgates / estornos e duplicidades, with totals, and each line
 * can be reclassified from here (same modal as the Conciliação).
 */
type Conta = { id: number; responsavel?: string; bancoNome?: string; numConta?: string };

const dataBR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const corLiquido = (v: number) => (v < 0 ? 'text-red-600' : v > 0 ? 'text-green-700' : 'text-gray-700');

const RelatorioSemEfeito: React.FC = () => {
	const [mes, setMes] = useState(mesAtualISO());
	const [contaId, setContaId] = useState<number | ''>('');
	const [contas, setContas] = useState<Conta[]>([]);
	const [planos, setPlanos] = useState<PlanoConta[]>([]);
	const [linhas, setLinhas] = useState<LinhaSemEfeito[] | null>(null);
	const [erro, setErro] = useState('');
	const [carregando, setCarregando] = useState(false);
	const [movimentoEdicao, setMovimentoEdicao] = useState<MovimentoBancario | null>(null);
	const [abrindoId, setAbrindoId] = useState<number | null>(null);
	// the search that is on screen (the inputs may have changed since)
	const [aplicado, setAplicado] = useState<{ mes: string; contaId: number | '' }>({ mes, contaId });

	const buscar = async (filtro = { mes, contaId }) => {
		const periodo = intervaloDoMes(filtro.mes);
		if (!periodo) {
			toast.error('Escolha o mês.');
			return;
		}
		setCarregando(true);
		setErro('');
		try {
			setLinhas(await getRelatorioSemEfeito(periodo.inicio, periodo.fim, filtro.contaId || undefined));
			setAplicado(filtro);
		} catch (e) {
			setErro(e instanceof Error ? e.message : 'Não foi possível carregar o relatório.');
		} finally {
			setCarregando(false);
		}
	};

	useEffect(() => {
		listarContas()
			.then((c) => setContas(c as unknown as Conta[]))
			.catch(() => undefined);
		listarPlanoContas()
			.then(setPlanos)
			.catch(() => undefined);
		buscar();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	const grupos = useMemo(() => agruparSemEfeito(linhas ?? []), [linhas]);
	const geral = useMemo(() => totaisSemEfeito(linhas ?? []), [linhas]);

	const abrirReclassificacao = async (id: number) => {
		setAbrindoId(id);
		try {
			setMovimentoEdicao(await buscarMovimentoBancarioById(id));
		} catch {
			toast.error('Não foi possível abrir o lançamento.');
		} finally {
			setAbrindoId(null);
		}
	};

	const fecharReclassificacao = () => {
		setMovimentoEdicao(null);
		buscar(aplicado);
	};

	const salvarReclassificacao = async (dados: DadosConciliacao) => {
		if (!movimentoEdicao) return;
		await salvarMovimentoBancario(montarMovimentoConciliacaoIndividual(movimentoEdicao, dados));
		toast.success('Lançamento reclassificado.');
		fecharReclassificacao();
	};

	const salvarVarios = async (movimentos: MovimentoBancarioEdicao[]) => {
		for (const m of movimentos) await salvarMovimentoBancario(m, { silencioso: true });
		toast.success(`${movimentos.length} lançamento(s) reclassificado(s).`);
		fecharReclassificacao();
	};

	const exportarExcel = () => {
		if (!linhas) return;
		const wb = XLSX.utils.book_new();
		const resumo = grupos.map((g) => ({ Grupo: g.titulo, Lançamentos: g.totais.quantidade, Entradas: g.totais.entradas, Saídas: g.totais.saidas, Líquido: g.totais.liquido }));
		resumo.push({ Grupo: 'Total', Lançamentos: geral.quantidade, Entradas: geral.entradas, Saídas: geral.saidas, Líquido: geral.liquido });
		const fmt = { Entradas: FORMATO_BRL, Saídas: FORMATO_BRL, Líquido: FORMATO_BRL };
		XLSX.utils.book_append_sheet(wb, planilhaComFormatos(resumo, fmt, { Grupo: 28, Lançamentos: 12, Entradas: 18, Saídas: 18, Líquido: 18 }), 'Resumo');
		for (const g of grupos) {
			const rows = g.linhas.map((l) => ({ Data: dataBR(l.dtMovimento), Conta: l.conta, Histórico: l.historico, Valor: Number(l.valor) }));
			const ws = rows.length
				? planilhaComFormatos(rows, { Valor: FORMATO_BRL }, { Data: 12, Conta: 18, Histórico: 48, Valor: 18 })
				: XLSX.utils.aoa_to_sheet([['Nenhum lançamento no período.']]);
			XLSX.utils.book_append_sheet(wb, ws, g.titulo.slice(0, 31));
		}
		XLSX.writeFile(wb, `movimentacoes_sem_efeito_${aplicado.mes}.xlsx`);
	};

	const nomeConta = (c: Conta) => [c.responsavel, c.bancoNome].filter(Boolean).join(' · ') || `Conta ${c.id}`;

	return (
		<div className="min-h-screen">
			<div className="max-w-8xl mx-auto">
				<BreadCrumb grupo="Relatórios" pagina="Movimentações sem efeito" />

				<form
					className="bg-white border border-gray-200 rounded-xl shadow-sm p-4 mb-4 flex flex-wrap items-end gap-3"
					onSubmit={(e) => {
						e.preventDefault();
						buscar();
					}}
				>
					<label className="flex flex-col gap-1 text-sm">
						<span className="font-medium text-gray-700">Mês</span>
						<input type="month" className="p-2 border rounded" value={mes} onChange={(e) => setMes(e.target.value)} aria-label="Mês" />
					</label>
					<label className="flex flex-col gap-1 text-sm min-w-[220px]">
						<span className="font-medium text-gray-700">Conta</span>
						<select className="p-2 border rounded" value={contaId} onChange={(e) => setContaId(e.target.value ? Number(e.target.value) : '')} aria-label="Conta">
							<option value="">Todas as contas</option>
							{contas.map((c) => (
								<option key={c.id} value={c.id}>
									{nomeConta(c)}
								</option>
							))}
						</select>
					</label>
					<button type="submit" className="bg-orange-500 hover:bg-orange-600 text-white rounded px-4 py-2 flex items-center gap-2" disabled={carregando}>
						<FontAwesomeIcon icon={faSearch} /> {carregando ? 'Buscando…' : 'Buscar'}
					</button>
					<button
						type="button"
						onClick={exportarExcel}
						disabled={!linhas || linhas.length === 0}
						className="ml-auto border border-green-600 text-green-700 hover:bg-green-50 rounded px-4 py-2 flex items-center gap-2 disabled:opacity-50"
					>
						<FontAwesomeIcon icon={faFileExcel} /> Exportar Excel
					</button>
				</form>

				{erro && (
					<p role="alert" className="mb-4 rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
						{erro}
					</p>
				)}

				{linhas && (
					<>
						<p className="text-sm text-gray-600 mb-3">
							{rotuloMes(aplicado.mes)} · {aplicado.contaId ? nomeConta(contas.find((c) => c.id === aplicado.contaId) ?? { id: Number(aplicado.contaId) }) : 'todas as contas'} ·{' '}
							{geral.quantidade} lançamento(s)
						</p>

						{/* One card per group: what came in, what went out and the net */}
						<div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-5" data-testid="resumo-sem-efeito">
							{grupos.map((g) => (
								<a key={g.grupo} href={`#grupo-${g.grupo}`} className="bg-white border border-gray-200 rounded-xl p-4 hover:border-orange-300">
									<p className="text-sm font-semibold text-gray-800">{g.titulo}</p>
									<p className="text-xs text-gray-500 mb-2">{g.totais.quantidade} lançamento(s)</p>
									<dl className="text-sm grid grid-cols-2 gap-y-0.5">
										<dt className="text-gray-600">Entradas</dt>
										<dd className="text-right tabular-nums text-green-700">{brl(g.totais.entradas)}</dd>
										<dt className="text-gray-600">Saídas</dt>
										<dd className="text-right tabular-nums text-red-600">{brl(-g.totais.saidas)}</dd>
										<dt className="font-semibold text-gray-800 border-t pt-1">Líquido</dt>
										<dd className={`text-right tabular-nums font-semibold border-t pt-1 ${corLiquido(g.totais.liquido)}`}>{brl(g.totais.liquido)}</dd>
									</dl>
								</a>
							))}
						</div>

						{grupos.map((g) => (
							<section key={g.grupo} id={`grupo-${g.grupo}`} className="bg-white border border-gray-200 rounded-xl shadow-sm mb-5 overflow-hidden" aria-label={g.titulo}>
								<header className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3 border-b bg-gray-50">
									<div>
										<h2 className="text-base font-bold text-gray-800">{g.titulo}</h2>
										<p className="text-xs text-gray-600">{g.descricao}</p>
									</div>
									<p className="text-sm tabular-nums">
										Entradas <span className="text-green-700">{brl(g.totais.entradas)}</span> · Saídas{' '}
										<span className="text-red-600">{brl(-g.totais.saidas)}</span> · Líquido{' '}
										<strong className={corLiquido(g.totais.liquido)}>{brl(g.totais.liquido)}</strong>
									</p>
								</header>
								{g.linhas.length === 0 ? (
									<p className="px-4 py-4 text-sm text-gray-500">Nenhum lançamento neste mês.</p>
								) : (
									<div className="overflow-x-auto">
										<table className="w-full text-sm min-w-[640px]">
											<thead className="text-left text-gray-600">
												<tr>
													<th className="px-4 py-2 w-28">Data</th>
													<th className="px-4 py-2">Conta</th>
													<th className="px-4 py-2">Histórico</th>
													<th className="px-4 py-2 text-right">Valor</th>
													<th className="px-4 py-2 w-36" />
												</tr>
											</thead>
											<tbody>
												{g.linhas.map((l) => (
													<tr key={l.id} className="border-t hover:bg-gray-50">
														<td className="px-4 py-2 whitespace-nowrap">{dataBR(l.dtMovimento)}</td>
														<td className="px-4 py-2 whitespace-nowrap">
															<span className="inline-flex items-center gap-2">
																{l.bancoCodigo && <img src={getBancoLogo(l.bancoCodigo)} alt="" className="w-5 h-5 object-contain" />}
																{l.conta}
															</span>
														</td>
														<td className="px-4 py-2">{l.historico}</td>
														<td className={`px-4 py-2 text-right tabular-nums whitespace-nowrap ${l.valor < 0 ? 'text-red-600' : 'text-green-700'}`}>{brl(l.valor)}</td>
														<td className="px-4 py-2 text-right">
															<button
																type="button"
																onClick={() => abrirReclassificacao(l.id)}
																disabled={abrindoId === l.id}
																className="text-blue-700 hover:underline inline-flex items-center gap-1 disabled:opacity-50"
																aria-label={`Reclassificar ${l.historico} ${brl(l.valor)}`}
															>
																<FontAwesomeIcon icon={faPen} /> Reclassificar
															</button>
														</td>
													</tr>
												))}
											</tbody>
										</table>
									</div>
								)}
							</section>
						))}

						<p className="text-sm text-gray-700 mb-8">
							<strong>Total do mês:</strong> entradas {brl(geral.entradas)}, saídas {brl(-geral.saidas)}, líquido{' '}
							<strong className={corLiquido(geral.liquido)}>{brl(geral.liquido)}</strong>.
						</p>
					</>
				)}

				{/* Always mounted, opened by isOpen: unmounting an open react-modal left the whole page aria-hidden */}
				<ConciliarPlano
					isOpen={movimentoEdicao != null}
					onClose={fecharReclassificacao}
					movimento={movimentoEdicao ?? ({} as MovimentoBancario)}
					planos={planos}
					handleConcilia={salvarReclassificacao}
					movimentosSelecionados={movimentoEdicao ? [movimentoEdicao] : []}
					onConciliaMultiplos={salvarVarios}
				/>
			</div>
		</div>
	);
};

export default RelatorioSemEfeito;
