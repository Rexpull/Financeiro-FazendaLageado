import React, { useMemo, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faSort, faSortDown, faSortUp } from '@fortawesome/free-solid-svg-icons';
import { brl } from '../../Utils/formatos';
import { formatarDataISO } from '../../Utils/dataSemFuso';
import { ordenarVencimentos, somaValores, type ColunaVencimento, type OrdemVencimento, type VencimentoParcela } from './financiamentosRelatorio';
import { formatarMatricula, separarMatriculas } from '../../../../backend/src/utils/matriculas';

const th = 'px-2 sm:px-3 py-2.5 text-xs font-semibold text-gray-600 uppercase tracking-wide whitespace-nowrap bg-gray-50 shadow-[inset_0_-1px_0_#e5e7eb]';
const td = 'px-2 sm:px-3 py-2.5 text-[13px] sm:text-sm text-gray-700 align-top';
const num = 'text-right tabular-nums whitespace-nowrap';

export const textoTaxa = (taxa: number | null | undefined) => (taxa == null ? '—' : `${String(taxa).replace('.', ',')}% a.a.`);
export const textoGarantiaVencimento = (garantia: string | null | undefined) =>
	garantia ? separarMatriculas(garantia).map(formatarMatricula).join(', ') : '—';

const COLUNAS: Array<{ id: ColunaVencimento; rotulo: string; direita?: boolean; title?: string }> = [
	{ id: 'data', rotulo: 'Vencimento' },
	{ id: 'contrato', rotulo: 'Contrato' },
	{ id: 'tomador', rotulo: 'Tomador' },
	{ id: 'credor', rotulo: 'Banco / credor' },
	{ id: 'taxa', rotulo: 'Taxa de juros', direita: true },
	{ id: 'garantia', rotulo: 'Garantia', title: 'Matrícula(s) dada(s) em garantia' },
	{ id: 'valor', rotulo: 'Valor', direita: true },
];

/**
 * Unpaid parcelas behind a bar of "Compromissos financeiros", one per row: due date, contract, tomador,
 * bank/creditor, interest rate, guarantee and value (asked by the client on 25/11/2026 to plan what falls
 * due in a month). Opens by due date; every column sorts.
 */
const TabelaVencimentosFinanciamento: React.FC<{ vencimentos: VencimentoParcela[]; hoje: string }> = ({ vencimentos, hoje }) => {
	const [ordem, setOrdem] = useState<OrdemVencimento>({ coluna: 'data', desc: false });
	const ordenados = useMemo(() => ordenarVencimentos(vencimentos, ordem), [vencimentos, ordem]);
	// Dates and text start ascending (next due date first); money and rate start with the biggest
	const ordenar = (coluna: ColunaVencimento) =>
		setOrdem((o) => (o.coluna === coluna ? { coluna, desc: !o.desc } : { coluna, desc: coluna === 'valor' || coluna === 'taxa' }));

	if (!vencimentos.length) return <div className="px-4 py-10 text-center text-sm text-gray-500">Nenhuma parcela a pagar.</div>;

	return (
		<div className="overflow-x-auto">
			<table className="w-full min-w-[760px]">
				<thead>
					<tr>
						{COLUNAS.map((c) => {
							const ativo = ordem.coluna === c.id;
							return (
								<th
									key={c.id}
									scope="col"
									className={`${th} ${c.direita ? 'text-right' : 'text-left'}`}
									aria-sort={ativo ? (ordem.desc ? 'descending' : 'ascending') : 'none'}
								>
									<button
										type="button"
										onClick={() => ordenar(c.id)}
										title={c.title ?? 'Clique para ordenar'}
										className={`inline-flex items-center gap-1.5 uppercase tracking-wide rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${ativo ? 'text-blue-700' : ''}`}
									>
										{c.rotulo}
										<FontAwesomeIcon
											icon={ativo ? (ordem.desc ? faSortDown : faSortUp) : faSort}
											className={`text-[10px] ${ativo ? 'text-blue-600' : 'text-gray-300'}`}
											aria-hidden
										/>
									</button>
								</th>
							);
						})}
					</tr>
				</thead>
				<tbody className="divide-y divide-gray-200">
					{ordenados.map((v) => {
						const c = v.contrato;
						const vencida = v.data < hoje;
						return (
							<tr key={v.idParcela} className="hover:bg-gray-50">
								<td className={`${td} whitespace-nowrap font-semibold ${vencida ? 'text-red-700' : 'text-gray-900'}`}>
									{formatarDataISO(v.data)}
									{vencida && <span className="block text-xs font-medium">vencida</span>}
								</td>
								<td className={`${td} [overflow-wrap:anywhere]`}>
									<span className="font-semibold text-gray-900">{c.numeroContrato || 'sem número'}</span>
									<span className="block text-xs text-gray-500">parcela {v.numParcela}</span>
								</td>
								<td className={`${td} [overflow-wrap:anywhere]`}>{c.tomador || '—'}</td>
								<td className={`${td} [overflow-wrap:anywhere]`}>{c.credor || '—'}</td>
								<td className={`${td} ${num}`}>{textoTaxa(c.taxaJurosAnual)}</td>
								<td className={`${td} [overflow-wrap:anywhere]`}>{textoGarantiaVencimento(c.numeroGarantia)}</td>
								<td className={`${td} ${num} font-bold text-gray-900`}>{brl(v.valor)}</td>
							</tr>
						);
					})}
				</tbody>
				<tfoot className="bg-gray-50 border-t-2 border-gray-200">
					<tr>
						<td className={`${td} font-semibold text-gray-900`}>Total</td>
						<td className={`${td} text-gray-500`} colSpan={5}>
							{vencimentos.length} {vencimentos.length === 1 ? 'parcela' : 'parcelas'}
						</td>
						<td className={`${td} ${num} font-bold text-gray-900`}>{brl(somaValores(vencimentos))}</td>
					</tr>
				</tfoot>
			</table>
		</div>
	);
};

export default TabelaVencimentosFinanciamento;
