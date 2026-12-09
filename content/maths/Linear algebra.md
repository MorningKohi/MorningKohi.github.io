---
title: Linear algebra
description: Starter notes on vectors, matrices, linear maps and eigenvalues.
tags:
  - maths
---

Linear algebra is the study of vectors and the **linear maps** between them. It underlies most of applied maths, from solving systems of equations to signal processing and machine learning.

Part of [[index|My wiki]].

## Vectors

A vector in $\mathbb{R}^n$ is an ordered list of $n$ real numbers. Two operations define the structure: adding vectors and scaling them by a number.

A **linear combination** of vectors $\mathbf{v}_1, \dots, \mathbf{v}_k$ is

$$
c_1 \mathbf{v}_1 + c_2 \mathbf{v}_2 + \dots + c_k \mathbf{v}_k
$$

- The **span** of the vectors is the set of all their linear combinations.
- The vectors are **linearly independent** if the only way to get $\mathbf{0}$ is with every $c_i = 0$.

## Matrices as linear maps

An $m \times n$ matrix $A$ describes a map $T : \mathbb{R}^n \to \mathbb{R}^m$ given by $T(\mathbf{x}) = A\mathbf{x}$. The map is linear because for any vectors $\mathbf{x}, \mathbf{y}$ and numbers $a, b$:

$$
T(a\mathbf{x} + b\mathbf{y}) = a\,T(\mathbf{x}) + b\,T(\mathbf{y})
$$

A good example is rotating the plane anticlockwise by an angle $\theta$:

$$
R_\theta =
\begin{bmatrix}
\cos\theta & -\sin\theta \\
\sin\theta & \cos\theta
\end{bmatrix}
$$

Applying $R_\theta$ and then $R_\phi$ is the same as applying $R_{\theta+\phi}$, so multiplying these matrices adds the angles.

## Eigenvalues and eigenvectors

A nonzero vector $\mathbf{v}$ is an **eigenvector** of $A$ with **eigenvalue** $\lambda$ if

$$
A\mathbf{v} = \lambda\mathbf{v}
$$

The eigenvalues are the solutions of $\det(A - \lambda I) = 0$.

Worked example with $A = \begin{bmatrix} 2 & 1 \\ 1 & 2 \end{bmatrix}$:

$$
\det(A - \lambda I) = (2-\lambda)^2 - 1 = 0 \quad\Rightarrow\quad \lambda = 1 \text{ or } \lambda = 3
$$

For $\lambda = 3$ the eigenvector is $(1, 1)$, since $A(1,1) = (3,3)$. For $\lambda = 1$ it is $(1, -1)$, since $A(1,-1) = (1,-1)$.

## To learn next

- [ ] Determinants and what they measure
- [ ] Solving systems of equations with Gaussian elimination
- [ ] Vector spaces, bases and dimension
- [ ] Diagonalisation
