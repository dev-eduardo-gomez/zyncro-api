import { Injectable } from '@nestjs/common';
import type { CollectionInvoice } from '../../domain/models/collection-invoice.js';
import { CollectionInvoiceRepository } from '../../domain/ports/collection-invoice-repository.js';
import { PrismaService } from '../../../shared/infrastructure/persistence/prisma/prisma.service.js';

@Injectable()
export class PrismaCollectionInvoiceRepository extends CollectionInvoiceRepository {
  constructor(private readonly prismaService: PrismaService) {
    super();
  }

  async findOpen(): Promise<CollectionInvoice[]> {
    const invoices = await this.prismaService.invoice.findMany({
      select: { id: true, status: true, dueDate: true },
      where: { status: { notIn: ['PAID', 'CANCELLED'] } },
    });

    return invoices.map((item) => ({
      id: item.id,
      status: item.status,
      dueDate: item.dueDate.toISOString().slice(0, 10),
    }));
  }

  async markOverdue(invoiceId: string): Promise<boolean> {
    const updated = await this.prismaService.invoice.updateMany({
      where: { id: invoiceId, status: 'PENDING' },
      data: {
        status: 'OVERDUE',
      },
    });

    return updated.count === 1;
  }
}
