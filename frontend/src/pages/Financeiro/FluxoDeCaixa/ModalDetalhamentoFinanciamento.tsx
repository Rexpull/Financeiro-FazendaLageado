import React, { useEffect, useMemo, useState } from 'react';
import Modal from 'react-modal';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faTimes, faChevronDown, faChevronRight } from '@fortawesome/free-solid-svg-icons';
import { FinanciamentoDetalhadoDTO } from '../../../../../backend/src/models/FinanciamentoDetalhadoDTO';
import { formatarMoeda } from '../../../Utils/formataMoeda';
import { formatarData } from '../../../Utils/formatarData';
import { abasDeConta, contaDoNovo, novoDeRenegociacao, somarNovos, valorDoNovo } from './detalheNovosRegras';

Modal.setAppElement('#root');

interface Props {
	isOpen: boolean;
	onClose: () => void;
	financiamentos: FinanciamentoDetalhadoDTO[];
	titulo: string;
}

const ModalDetalhamentoFinanciamento: React.FC<Props> = ({ isOpen, onClose, financiamentos, titulo }) => {
	const [expandido, setExpandido] = useState<{ [key: number]: boolean }>({});

	const toggleExpandir = (id: number) => {
		setExpandido((prev) => ({ ...prev, [id]: !prev[id] }));
	};

	// Dates are 'YYYY-MM-DD': format the text directly (new Date() would shift a day in UTC−3)
	const formatarDataBR = (data?: string | null) => {
		if (!data) return '—';
		const [a, m, d] = String(data).slice(0, 10).split('-');
		return a && m && d ? `${d}/${m}/${a}` : String(data);
	};
	const temTomador = financiamentos.some((f) => f.tomador);
	// "Créditos novos" carry the contract date and the accounts where the credit came in
	const contratosNovos = financiamentos.some((f) => f.dataContrato !== undefined);

	const getStatusClass = (status: string) => {
		if (status === 'Liquidado') return 'bg-green-100 text-green-800';
		if (status === 'Vencido') return 'bg-red-100 text-red-800';
		return 'bg-yellow-100 text-yellow-800';
	};

	const somaParcelas = (fin: FinanciamentoDetalhadoDTO) => fin.parcelas.reduce((pAcc, p) => pAcc + p.valor, 0);
	// Value of each contract that counts in this month; the rows add up to the footer.
	// Créditos novos: the valor do contrato (principal, what came into the bank), not the parcelas (18-19/12/2026)
	// Renegotiation: only its valor liberado em conta (23/12/2026)
	const valorNoMes = (fin: FinanciamentoDetalhadoDTO) =>
		contratosNovos ? valorDoNovo(fin) : fin.parcelas.length > 0 ? somaParcelas(fin) : fin.valorTotal;
	const totalGeral = contratosNovos ? somarNovos(financiamentos) : financiamentos.reduce((acc, fin) => acc + valorNoMes(fin), 0);
	const colunas = (temTomador ? 6 : 5) + (contratosNovos ? 2 : 0);
	// Créditos novos: one tab per account, like the "Pagos" detail (client, 23/12/2026)
	const abas = useMemo(() => (contratosNovos ? abasDeConta(financiamentos) : []), [contratosNovos, financiamentos]);
	const [aba, setAba] = useState('');
	useEffect(() => setAba(abas[0] ?? ''), [abas]);
	const visiveis = contratosNovos && aba ? financiamentos.filter((f) => contaDoNovo(f) === aba) : financiamentos;
	const totalAba = somarNovos(visiveis);

	return (
		<Modal
			isOpen={isOpen}
			onRequestClose={onClose}
			shouldCloseOnOverlayClick={false}
			className="bg-white rounded-lg shadow-lg w-full max-w-[1000px] mx-auto border border-gray-300"
			overlayClassName="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50"
		>
			<div className="flex justify-between items-center bg-gray-100 px-6 py-4 rounded-t-lg border-b">
				<h2 className="text-xl font-bold text-primary tracking-wide">{titulo}</h2>
				<button onClick={onClose} className="text-gray-500 hover:text-red-600 p-2 rounded-full border border-gray-300 bg-white transition">
					<FontAwesomeIcon icon={faTimes} size="lg" />
				</button>
			</div>
			{abas.length > 0 && (
				<div className="flex flex-wrap border-b px-4 bg-white" role="tablist" aria-label="Contas">
					{abas.map((c) => (
						<button
							key={c}
							type="button"
							role="tab"
							aria-selected={aba === c}
							onClick={() => setAba(c)}
							className={`px-4 py-2 text-sm font-semibold ${aba === c ? 'text-orange-600 border-b-2 border-orange-600' : 'text-gray-500'}`}
						>
							{c}
						</button>
					))}
				</div>
			)}
			<div className="p-6" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
				<table className="w-full min-w-[800px]">
					<thead className="bg-gray-100 text-gray-700">
						<tr>
							<th className="text-left px-3 py-2 w-12"></th>
							<th className="text-left px-3 py-2">Contrato</th>
							{contratosNovos && <th className="text-left px-3 py-2">Data da contratação</th>}
							{contratosNovos && (
								<th className="text-left px-3 py-2" title="Conta onde o crédito do contrato entrou">
									Conta
								</th>
							)}
							<th className="text-left px-3 py-2">Banco / credor</th>
							{temTomador && <th className="text-left px-3 py-2">Tomador</th>}
							{contratosNovos ? (
								<>
									<th className="text-right px-3 py-2" title="Principal + juros: não entra no caixa">
										Parcelas
									</th>
									<th className="text-right px-3 py-2" title="Valor que entrou na conta: é o que conta no fluxo de caixa">
										Valor do contrato
									</th>
								</>
							) : (
								<>
									<th className="text-right px-3 py-2">Valor do contrato</th>
									<th className="text-right px-3 py-2" title="Soma das parcelas deste contrato que entram no mês">
										No mês
									</th>
								</>
							)}
						</tr>
					</thead>
					<tbody>
						{visiveis.map((fin) => (
							<React.Fragment key={fin.id}>
								<tr className="border-b cursor-pointer hover:bg-gray-50" onClick={() => toggleExpandir(fin.id)}>
									<td className="px-3 py-2 text-center">
										<FontAwesomeIcon icon={expandido[fin.id] ? faChevronDown : faChevronRight} />
									</td>
									<td className="px-3 py-2 font-semibold text-primary">
										{fin.numeroContrato}
										{contratosNovos && novoDeRenegociacao(fin) && (
											<span className="block text-xs font-normal text-purple-700">renegociação: só o crédito liberado em conta</span>
										)}
									</td>
									{contratosNovos && <td className="px-3 py-2 whitespace-nowrap">{formatarDataBR(fin.dataContrato)}</td>}
									{contratosNovos && (
										<td className="px-3 py-2" title={fin.contas?.length ? undefined : 'Nenhum crédito ligado a este contrato na conciliação'}>
											{fin.contas?.length ? fin.contas.join(', ') : '—'}
										</td>
									)}
									<td className="px-3 py-2">{fin.credor}</td>
									{temTomador && <td className="px-3 py-2">{fin.tomador || '—'}</td>}
									<td className="px-3 py-2 text-right text-gray-600 tabular-nums">
										{formatarMoeda(contratosNovos ? somaParcelas(fin) : fin.valorTotal)}
									</td>
									<td className="px-3 py-2 text-right font-bold text-primary tabular-nums">{formatarMoeda(valorNoMes(fin))}</td>
								</tr>
								{expandido[fin.id] && (
									<tr className="bg-gray-50">
										<td colSpan={colunas} className="p-3">
											<div className="border rounded-lg overflow-hidden">
												<table className="w-full">
													<thead className="bg-gray-200 text-gray-600 text-sm">
														<tr>
															<th className="text-left px-3 py-1">Parcela</th>
															<th className="text-left px-3 py-1">Vencimento</th>
															<th className="text-left px-3 py-1">Liquidação</th>
															<th className="text-left px-3 py-1">Status</th>
															<th className="text-right px-3 py-1">Valor</th>
														</tr>
													</thead>
													<tbody>
														{fin.parcelas.map((p) => (
															<tr key={p.id} className="border-b bg-white">
																<td className="px-3 py-2">{p.numParcela}</td>
																<td className="px-3 py-2">{formatarDataBR(p.dt_vencimento)}</td>
																<td className="px-3 py-2">{formatarDataBR(p.dt_liquidacao)}</td>
																<td className={`px-3 py-2`}>
																	<span className={`px-2 py-1 rounded font-semibold text-sm ${getStatusClass(p.status)}`}>{p.status}</span>
																</td>
																<td className="px-3 py-2 text-right font-semibold">{formatarMoeda(p.valor)}</td>
															</tr>
														))}
													</tbody>
												</table>
											</div>
										</td>
									</tr>
								)}
							</React.Fragment>
						))}
					</tbody>
				</table>
			</div>
			<div className="flex justify-end items-center px-6 py-4 border-t gap-3 mt-auto bg-gray-50 rounded-b-lg">
				{abas.length > 1 && (
					<div className="mr-auto text-sm font-semibold text-gray-700 tabular-nums">Total da conta: R$ {formatarMoeda(totalAba)}</div>
				)}
				<div className="text-right text-lg font-bold text-primary">Total do mês: R$ {formatarMoeda(totalGeral)}</div>
				<button onClick={onClose} className="bg-gray-300 text-gray-700 font-bold px-5 py-2 rounded hover:bg-red-400 hover:text-white transition">
					Fechar
				</button>
			</div>
		</Modal>
	);
};

export default ModalDetalhamentoFinanciamento; 