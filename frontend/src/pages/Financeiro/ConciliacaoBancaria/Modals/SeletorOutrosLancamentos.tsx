import React, { useEffect, useState } from 'react';
import Modal from 'react-modal';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faTimes, faSearch } from '@fortawesome/free-solid-svg-icons';
import type { MovimentoBancario } from '../../../../../../backend/src/models/MovimentoBancario';
import { listarMovimentosBancariosPaginado } from '../../../../services/movimentoBancarioService';
import { brl } from '../../../../Utils/formatos';
import { janelaDeBusca, situacaoDoLancamento } from './lancamentosContrato';

/**
 * Picks the other credits/debits of the same contract, from the same bank account (asked by the client on 30/11/2026:
 * "não estou vendo um meio de procurar o outro débito"). Opens around the date of the line being classified.
 */
type Props = {
	isOpen: boolean;
	onClose: () => void;
	movimentoBase: MovimentoBancario;
	idContrato: number | null;
	nomeContrato: (id: number) => string | undefined;
	jaEscolhidos: MovimentoBancario[];
	onConfirmar: (escolhidos: MovimentoBancario[]) => void;
};

const dataBR = (iso?: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

const SeletorOutrosLancamentos: React.FC<Props> = ({ isOpen, onClose, movimentoBase, idContrato, nomeContrato, jaEscolhidos, onConfirmar }) => {
	const [inicio, setInicio] = useState('');
	const [fim, setFim] = useState('');
	const [texto, setTexto] = useState('');
	const [valor, setValor] = useState('');
	const [linhas, setLinhas] = useState<MovimentoBancario[] | null>(null);
	const [erro, setErro] = useState('');
	const [marcados, setMarcados] = useState<Map<number, MovimentoBancario>>(new Map());

	const buscar = async (filtros: { inicio: string; fim: string; texto: string; valor: string }) => {
		setLinhas(null);
		setErro('');
		try {
			const r = await listarMovimentosBancariosPaginado(
				1,
				200,
				movimentoBase.idContaCorrente,
				filtros.inicio || undefined,
				filtros.fim || undefined,
				undefined,
				undefined,
				undefined,
				filtros.texto || undefined,
				filtros.valor || undefined,
			);
			setLinhas(r.movimentos.filter((m) => m.id !== movimentoBase.id));
		} catch (e) {
			setErro(e instanceof Error && e.message ? e.message : 'Não foi possível buscar os lançamentos.');
			setLinhas([]);
		}
	};

	useEffect(() => {
		if (!isOpen) return;
		const j = janelaDeBusca(movimentoBase.dtMovimento);
		setInicio(j.inicio);
		setFim(j.fim);
		setTexto('');
		setValor('');
		setMarcados(new Map(jaEscolhidos.map((m) => [m.id, m])));
		buscar({ inicio: j.inicio, fim: j.fim, texto: '', valor: '' });
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [isOpen, movimentoBase.id]);

	const alternar = (m: MovimentoBancario) =>
		setMarcados((atual) => {
			const novo = new Map(atual);
			if (novo.has(m.id)) novo.delete(m.id);
			else novo.set(m.id, m);
			return novo;
		});

	const escolhidos = [...marcados.values()];

	return (
		<Modal
			isOpen={isOpen}
			onRequestClose={onClose}
			className="bg-white rounded-lg shadow-lg w-full max-w-3xl mx-auto max-h-[90vh] flex flex-col"
			overlayClassName="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-100 p-4"
			contentLabel="Adicionar outros lançamentos ao contrato"
		>
			<div className="flex justify-between items-center px-5 py-3 border-b">
				<h2 className="text-lg font-semibold text-gray-800">Adicionar outros lançamentos ao contrato</h2>
				<button onClick={onClose} className="text-gray-500 hover:text-gray-700" aria-label="Fechar" title="Fechar">
					<FontAwesomeIcon icon={faTimes} />
				</button>
			</div>

			<form
				className="grid grid-cols-2 md:grid-cols-5 gap-2 px-5 py-3 border-b bg-gray-50 text-sm"
				onSubmit={(e) => {
					e.preventDefault();
					buscar({ inicio, fim, texto, valor });
				}}
			>
				<label className="flex flex-col gap-1">
					<span className="text-gray-600">De</span>
					<input type="date" className="p-1.5 border rounded" value={inicio} onChange={(e) => setInicio(e.target.value)} />
				</label>
				<label className="flex flex-col gap-1">
					<span className="text-gray-600">Até</span>
					<input type="date" className="p-1.5 border rounded" value={fim} onChange={(e) => setFim(e.target.value)} />
				</label>
				<label className="flex flex-col gap-1 col-span-2 md:col-span-1">
					<span className="text-gray-600">Histórico contém</span>
					<input type="text" className="p-1.5 border rounded" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="ex.: PIX" />
				</label>
				<label className="flex flex-col gap-1">
					<span className="text-gray-600">Valor</span>
					<input type="text" className="p-1.5 border rounded" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="ex.: 50000" />
				</label>
				<div className="flex items-end">
					<button type="submit" className="w-full bg-orange-500 hover:bg-orange-600 text-white rounded px-3 py-1.5 flex items-center justify-center gap-2">
						<FontAwesomeIcon icon={faSearch} /> Buscar
					</button>
				</div>
			</form>

			<div className="flex-1 overflow-auto px-5 py-2">
				{erro && (
					<p role="alert" className="text-red-600 text-sm py-2">
						{erro}
					</p>
				)}
				{linhas === null ? (
					<p className="text-sm text-gray-500 py-4">Buscando…</p>
				) : linhas.length === 0 ? (
					<p className="text-sm text-gray-500 py-4">Nenhum lançamento desta conta no período. Mude as datas ou a busca.</p>
				) : (
					<table className="w-full text-sm">
						<thead className="text-left text-gray-600 sticky top-0 bg-white">
							<tr>
								<th className="py-1.5 w-8" />
								<th className="py-1.5">Data</th>
								<th className="py-1.5">Histórico</th>
								<th className="py-1.5 text-right">Valor</th>
								<th className="py-1.5 pl-3">Hoje está como</th>
							</tr>
						</thead>
						<tbody>
							{linhas.map((m) => {
								const s = situacaoDoLancamento(m, idContrato, nomeContrato);
								const cor = s.tipo === 'neste' ? 'text-green-700' : s.tipo === 'outro' ? 'text-amber-700' : s.tipo === 'pendente' ? 'text-gray-500' : 'text-gray-700';
								return (
									<tr key={m.id} className="border-t hover:bg-orange-50 cursor-pointer" onClick={() => alternar(m)}>
										<td className="py-1.5">
											<input
												type="checkbox"
												checked={marcados.has(m.id)}
												onChange={() => alternar(m)}
												onClick={(e) => e.stopPropagation()}
												aria-label={`Adicionar ${m.historico} ${brl(m.valor)}`}
											/>
										</td>
										<td className="py-1.5 whitespace-nowrap">{dataBR(m.dtMovimento)}</td>
										<td className="py-1.5">{m.historico}</td>
										<td className={`py-1.5 text-right whitespace-nowrap ${m.tipoMovimento === 'D' ? 'text-red-600' : 'text-green-700'}`}>{brl(m.valor)}</td>
										<td className={`py-1.5 pl-3 ${cor}`}>{s.texto}</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				)}
			</div>

			<div className="flex flex-wrap justify-between items-center gap-3 px-5 py-3 border-t">
				<span className="text-sm text-gray-600">
					{escolhidos.length === 0 ? 'Nenhum lançamento marcado.' : `${escolhidos.length} marcado(s). Ao salvar, todos ficam ligados ao contrato.`}
				</span>
				<div className="flex gap-2">
					<button onClick={onClose} className="px-4 py-2 border rounded text-gray-700 hover:bg-gray-100">
						Cancelar
					</button>
					<button
						onClick={() => {
							onConfirmar(escolhidos);
							onClose();
						}}
						className="px-4 py-2 rounded bg-blue-600 hover:bg-blue-700 text-white"
					>
						Adicionar
					</button>
				</div>
			</div>
		</Modal>
	);
};

export default SeletorOutrosLancamentos;
