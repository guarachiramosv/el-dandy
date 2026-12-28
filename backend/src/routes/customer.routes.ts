import { requireAdmin } from '../middlewares/auth';
import { Router } from 'express';
import {
  addCreditPayment,
  createCustomer,
  deleteCustomer,
  getAllCustomers,
  getCustomerById,
  updateCustomer,
} from '../controllers/customer.controller';

const router = Router();

router.get('/', getAllCustomers);
router.post('/credits/:cuentaId/payments', addCreditPayment);
router.get('/:id', getCustomerById);
router.post('/', createCustomer);
router.put('/:id', requireAdmin, updateCustomer);
router.delete('/:id', requireAdmin, deleteCustomer);

export default router;
