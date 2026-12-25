import { createContext, useContext } from 'react';

export type AddExpenseControls = { openAddExpense: (groupId?: string) => void };

export const AddExpenseContext = createContext<AddExpenseControls>({
  openAddExpense: () => {},
});

export function useAddExpense() {
  return useContext(AddExpenseContext);
}
