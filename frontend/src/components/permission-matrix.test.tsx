import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { PermissionMatrix } from './permission-matrix';
import type { Permission } from '../lib/types';

afterEach(cleanup);
const groups=Object.fromEntries(['jobs','accounts'].map(module=>[module,['view','create','export'].map(action=>({id:`${module}-${action}`,module,action}))])) as Record<string,Permission[]>;
function Harness({locked=false,limited=false}:{locked?:boolean;limited?:boolean}){const [value,setValue]=useState<string[]>([]);return <><PermissionMatrix groups={groups} value={value} onChange={setValue} readOnly={locked} canGrant={p=>!limited||p.action==='view'}/><output data-testid="selected">{value.join(',')}</output></>;}
test('higher actions imply view and clearing view clears dependent actions',()=>{render(<Harness/>);fireEvent.click(screen.getByLabelText('Jobs create'));expect(screen.getByLabelText('Jobs view')).toBeChecked();fireEvent.click(screen.getByLabelText('Jobs view'));expect(screen.getByTestId('selected')).toBeEmptyDOMElement();});
test('row, column, global selection and clear use the live catalogue',()=>{render(<Harness/>);fireEvent.click(screen.getByLabelText('Select all Jobs permissions'));expect(screen.getByTestId('selected')).toHaveTextContent('jobs-create,jobs-export,jobs-view');fireEvent.click(screen.getByRole('button',{name:'Clear all'}));fireEvent.click(screen.getByLabelText('Select all export permissions'));expect(screen.getByLabelText('Accounts view')).toBeChecked();expect(screen.getByLabelText('Jobs export')).toBeChecked();fireEvent.click(screen.getByRole('button',{name:'Select all'}));expect(screen.getByTestId('selected').textContent?.split(',')).toHaveLength(6);});
test('locked matrix cannot be changed and delegated bulk selection never grants unheld actions',()=>{const locked=render(<Harness locked/>);expect(screen.getAllByRole('checkbox').every(x=>(x as HTMLInputElement).disabled)).toBe(true);locked.unmount();render(<Harness limited/>);expect(screen.getByLabelText('Jobs create')).toBeDisabled();fireEvent.click(screen.getByRole('button',{name:'Select all'}));expect(screen.getByTestId('selected')).toHaveTextContent('accounts-view,jobs-view');});
